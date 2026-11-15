/**
 * Import worker: file parsing, column profiling, deterministic model
 * inference, and batch serving for the run phase. The UI thread never holds
 * file bytes or full row sets.
 */
import type {
  ColumnProfile, EntityModel, ImportModel, InferenceResult, JoinCandidate,
  PreviewCounts, RelModel, TableProfile,
} from "./types";
import { coerceImportCell } from "./model";

const MAX_BYTES = 256 * 1024 * 1024;
const MAX_ROWS = 200000;
const SAMPLE_ROWS = 20000;

interface Table {
  columns: string[];
  rows: string[][];
  format: string;
}
const tables = new Map<string, Table>();

/* ------------------------------------------------------------------ parse */

function sniffDelimiter(head: string): string {
  let best = ",", bestN = -1;
  for (const d of [",", ";", "\t", "|"]) {
    let n = 0, q = false;
    for (const c of head.slice(0, 8192)) {
      if (c === '"') q = !q;
      else if (c === d && !q) n++;
    }
    if (n > bestN) { bestN = n; best = d; }
  }
  return best;
}

function splitRows(text: string, d: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === d) { cur.push(cell); cell = ""; }
    else if (c === "\n") { cur.push(cell); rows.push(cur); cur = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || cur.length) { cur.push(cell); rows.push(cur); }
  return rows.filter((r) => r.length && !(r.length === 1 && r[0] === ""));
}

function parseTable(text: string, format: string): { columns: string[]; rows: string[][]; delimiter?: string } {
  if (format === "json" || format === "jsonl") {
    const objs: Record<string, unknown>[] = format === "jsonl"
      ? text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => JSON.parse(l))
      : (Array.isArray(JSON.parse(text)) ? JSON.parse(text) : [JSON.parse(text)]);
    const columns: string[] = [];
    for (const o of objs) for (const k of Object.keys(o)) if (!columns.includes(k)) columns.push(k);
    const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
    return { columns, rows: objs.map((o) => columns.map((k) => cell(o[k]))) };
  }
  const delimiter = sniffDelimiter(text);
  const grid = splitRows(text, delimiter);
  const columns = (grid[0] ?? []).map((c, i) => c.trim() || `col${i + 1}`);
  return { columns, rows: grid.slice(1), delimiter };
}

/* ---------------------------------------------------------------- profile */

const INT = /^-?\d+$/;
const FLOAT = /^-?\d*(\.\d+)?(e-?\d+)?$/i;
const BOOL = /^(true|false)$/i;
const DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function inferType(values: string[]): { type: string; confidence: number } {
  const vals = values.filter((v) => v !== "");
  if (!vals.length) return { type: "string", confidence: 0 };
  const tests: [RegExp, string][] = [[INT, "int"], [FLOAT, "float"], [BOOL, "bool"], [DATE, "datetime"]];
  for (const [re, t] of tests) {
    const hit = vals.filter((v) => re.test(v.trim())).length;
    if (hit === vals.length) return { type: t, confidence: 1 };
    if (hit / vals.length > 0.9) return { type: t, confidence: Math.round((hit / vals.length) * 100) / 100 };
  }
  return { type: "string", confidence: 1 };
}

function profileTable(sourceId: string, t: Table): TableProfile {
  const sample = t.rows.slice(0, SAMPLE_ROWS);
  const columns: ColumnProfile[] = t.columns.map((name, ci) => {
    const vals = sample.map((r) => r[ci] ?? "");
    const nonNull = vals.filter((v) => v !== "");
    const distinct = new Set(nonNull).size;
    const { type, confidence } = inferType(vals);
    return {
      name, type, confidence,
      nullRatio: Math.round(((vals.length - nonNull.length) / Math.max(1, vals.length)) * 1000) / 1000,
      distinct, distinctRatio: nonNull.length ? Math.round((distinct / nonNull.length) * 1000) / 1000 : 0,
      samples: [...new Set(nonNull)].slice(0, 3),
    };
  });
  return { sourceId, rows: t.rows.length, columns, truncated: t.rows.length >= MAX_ROWS };
}

/* ------------------------------------------------------------------ infer */

const pascal = (s: string) =>
  s.replace(/\.[^.]+$/, "").split(/[^A-Za-z0-9]+/).filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("") || "Imported";
const scream = (s: string) =>
  (s.replace(/_id$/i, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "RELATED").toUpperCase();
const isKeyish = (c: ColumnProfile) => c.distinctRatio >= 0.98 && c.nullRatio === 0;

function inferModel(profiles: TableProfile[], names: Map<string, string>): InferenceResult {
  const entities: EntityModel[] = [];
  const rels: RelModel[] = [];
  const joins: JoinCandidate[] = [];
  const questions: InferenceResult["questions"] = [];
  let n = 0;

  // one file entity per source
  for (const p of profiles) {
    const keys = p.columns.filter(isKeyish).sort((a, b) =>
      (/_id$/i.test(b.name) ? 1 : 0) - (/_id$/i.test(a.name) ? 1 : 0) || b.distinctRatio - a.distinctRatio);
    const key = keys[0]?.name ?? p.columns[0]?.name ?? "row";
    entities.push({
      id: `e${++n}`, sourceId: p.sourceId, label: pascal(names.get(p.sourceId) ?? p.sourceId),
      key, columns: p.columns.map((c) => c.name), kind: "file",
      reason: keys[0] ? `"${key}" is unique across sampled rows` : "no unique column found; first column used as key (edit me)",
    });
    if (!keys[0]) questions.push({ id: `q${n}`, text: `Which column identifies a ${entities[entities.length - 1].label}?`, options: p.columns.map((c) => c.name) });
    // categorical split-outs
    for (const c of p.columns) {
      if (c.name === key) continue;
      if (c.distinct > 0 && c.distinct <= 12 && c.distinctRatio <= 0.05) {
        const cat: EntityModel = {
          id: `e${++n}`, sourceId: p.sourceId, label: pascal(c.name), key: c.name,
          columns: [c.name], kind: "categorical", fromColumn: c.name,
          reason: `${c.distinct} distinct values (${Math.round(c.distinctRatio * 100)}% of rows)`,
        };
        entities.push(cat);
        rels.push({
          id: `r${n}`, type: scream(c.name), from: entities.find((e) => e.sourceId === p.sourceId && e.kind === "file")!.id,
          to: cat.id, via: { sourceId: p.sourceId, fromCol: key, toCol: c.name },
          direction: "out", matchPct: 100, reason: `each row links to its ${c.name} value`,
        });
      } else if (c.distinct > 12 && c.distinct <= 24 && c.distinctRatio <= 0.05) {
        questions.push({ id: `q${c.name}`, text: `\`${c.name}\` as its own entity or a plain property?`, options: ["Entity", "Property"] });
      }
    }
  }

  // cross-file joins on overlapping value sets
  const colValues = new Map<string, Set<string>>();
  for (const p of profiles) {
    const t = tables.get(p.sourceId)!;
    p.columns.forEach((c, ci) => {
      if (c.distinctRatio < 0.5 || c.distinct > 100000) return;
      const s = new Set<string>();
      for (const r of t.rows) { const v = r[ci] ?? ""; if (v !== "") s.add(v); }
      colValues.set(`${p.sourceId}::${c.name}`, s);
    });
  }
  const keys = [...colValues.keys()];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const [s1, c1] = keys[i].split("::"), [s2, c2] = keys[j].split("::");
    if (s1 === s2) continue;
    const a = colValues.get(keys[i])!, b = colValues.get(keys[j])!;
    if (!a.size || !b.size) continue;
    let hit = 0;
    const [small, big] = a.size <= b.size ? [a, b] : [b, a];
    for (const v of small) if (big.has(v)) hit++;
    const overlap = hit / small.size;
    if (overlap < 0.9 || hit < 3) continue;
    const e1 = entities.find((e) => e.sourceId === s1 && e.kind === "file")!;
    const e2 = entities.find((e) => e.sourceId === s2 && e.kind === "file")!;
    const c1p = profiles.find((p) => p.sourceId === s1)!.columns.find((c) => c.name === c1)!;
    const c2p = profiles.find((p) => p.sourceId === s2)!.columns.find((c) => c.name === c2)!;
    // direction: many side (non-key) -> key side
    const flip = !isKeyish(c1p) && isKeyish(c2p) ? false : isKeyish(c1p) && !isKeyish(c2p) ? true : false;
    const [from, to, via] = flip
      ? [e2, e1, { sourceId: s2, fromCol: e2.key, toCol: c2 }]
      : [e1, e2, { sourceId: s1, fromCol: e1.key, toCol: c1 }];
    joins.push({ left: { sourceId: s1, column: c1 }, right: { sourceId: s2, column: c2 }, overlap: Math.round(overlap * 100) / 100, leftKey: isKeyish(c1p), rightKey: isKeyish(c2p), reason: `${hit}/${small.size} values overlap` });
    rels.push({
      id: `r${++n}`, type: scream(flip ? c2 : c1), from: from.id, to: to.id, via,
      direction: "out", matchPct: Math.round(overlap * 100),
      reason: `${Math.round(overlap * 100)}% value overlap (${c1} ⇔ ${c2})`,
    });
  }
  return { model: { entities, rels }, joins, questions };
}

/* ----------------------------------------------------------------- serve */

function claimed(t: Table, e: EntityModel, model: ImportModel): Set<string> {
  // columns claimed by categorical entities of the same source stay out of file props
  const out = new Set<string>();
  if (e.kind === "file") for (const c of model.entities) if (c.kind === "categorical" && c.sourceId === e.sourceId && c.fromColumn) out.add(c.fromColumn);
  return out;
}

function entityRows(e: EntityModel, model: ImportModel, offset: number, limit: number): { rows: Record<string, unknown>[]; total: number; done: boolean } {
  const t = tables.get(e.sourceId)!;
  const drop = claimed(t, e, model);
  const attrs = e.kind === "file" && e.attrs?.length
    ? e.attrs.filter((a) => !drop.has(a.column))
    : e.columns.filter((c) => !drop.has(c)).map((c) => ({ column: c, prop: c, type: "" }));
  const idx = attrs.map((a) => t.columns.indexOf(a.column));
  const keyIdx = t.columns.indexOf(e.kind === "categorical" ? e.fromColumn! : e.key);
  const seen = e.kind === "categorical" ? new Set<string>() : null;
  const rows: Record<string, unknown>[] = [];
  let total = 0;
  for (const r of t.rows) {
    const k = r[keyIdx] ?? "";
    if (k === "") continue;
    if (seen) { if (seen.has(k)) continue; seen.add(k); }
    total++;
  }
  let i = -1;
  seen?.clear();
  for (const r of t.rows) {
    const k = r[keyIdx] ?? "";
    if (k === "") continue;
    if (seen) { if (seen.has(k)) continue; seen.add(k); }
    i++;
    if (i < offset) continue;
    if (rows.length >= limit) break;
    const o: Record<string, unknown> = {};
    attrs.forEach((a, j) => { o[a.prop] = idx[j] < 0 ? "" : coerceImportCell(r[idx[j]] ?? "", a.type); });
    rows.push(o);
  }
  return { rows, total, done: offset + rows.length >= total };
}

function relPairs(rel: RelModel, model: ImportModel, offset: number, limit: number): { pairs: { fromKey: unknown; toKey: unknown; props: Record<string, unknown> }[]; total: number; done: boolean } {
  if (!rel.via) return { pairs: [], total: 0, done: true };
  const t = tables.get(rel.via.sourceId)!;
  const fi = t.columns.indexOf(rel.via.fromCol), ti = t.columns.indexOf(rel.via.toCol);
  // coerce join keys exactly like entity rows so keyOf() matches across sides
  const keyType = (id: string) => {
    const e = model.entities.find((x) => x.id === id);
    const col = e?.kind === "categorical" ? e.fromColumn : e?.key;
    return e?.attrs?.find((a) => a.column === col)?.type ?? "";
  };
  const ft = keyType(rel.from), tt = keyType(rel.to);
  const pairs: { fromKey: unknown; toKey: unknown; props: Record<string, unknown> }[] = [];
  let total = 0;
  for (const r of t.rows) {
    const f = r[fi] ?? "", to = r[ti] ?? "";
    if (f === "" || to === "") continue;
    total++;
  }
  let i = -1;
  for (const r of t.rows) {
    const f = r[fi] ?? "", to = r[ti] ?? "";
    if (f === "" || to === "") continue;
    i++;
    if (i < offset) continue;
    if (pairs.length >= limit) break;
    pairs.push({ fromKey: coerceImportCell(f, ft), toKey: coerceImportCell(to, tt), props: {} });
  }
  return { pairs, total, done: offset + pairs.length >= total };
}

function counts(model: ImportModel): PreviewCounts {
  return {
    entities: model.entities.map((e) => ({ id: e.id, label: e.label, count: entityRows(e, model, 0, 1).total })),
    rels: model.rels.map((r) => ({ id: r.id, type: r.type, count: relPairs(r, model, 0, 1).total })),
    sampled: false,
  };
}

/* ------------------------------------------------------------------- wire */

type Req =
  | { id: number; kind: "attach"; sourceId: string; name: string; file: File }
  | { id: number; kind: "profile"; sourceId: string }
  | { id: number; kind: "infer"; names: [string, string][] }
  | { id: number; kind: "counts"; model: ImportModel }
  | { id: number; kind: "rows"; entity: EntityModel; model: ImportModel; offset: number; limit: number }
  | { id: number; kind: "pairs"; rel: RelModel; model: ImportModel; offset: number; limit: number }
  | { id: number; kind: "release"; sourceId: string };

const post = (m: object) => (self as unknown as { postMessage(m: object): void }).postMessage(m);

self.onmessage = async (e: MessageEvent<Req>) => {
  const m = e.data;
  try {
    switch (m.kind) {
      case "attach": {
        if (m.file.size > MAX_BYTES) throw new Error(`"${m.name}" is ${(m.file.size / 1048576).toFixed(0)} MB — over the 256 MB browser limit. Use the server/CLI path for files this large.`);
        const text = await m.file.text();
        const lower = m.name.toLowerCase();
        const format = lower.endsWith(".jsonl") || lower.endsWith(".ndjson") ? "jsonl" : lower.endsWith(".json") ? "json" : lower.endsWith(".tsv") ? "tsv" : "csv";
        const parsed = parseTable(text, format);
        tables.set(m.sourceId, { columns: parsed.columns, rows: parsed.rows.slice(0, MAX_ROWS), format });
        post({ id: m.id, ok: true, format, rows: Math.min(parsed.rows.length, MAX_ROWS), truncated: parsed.rows.length > MAX_ROWS });
        break;
      }
      case "profile": {
        const t = tables.get(m.sourceId);
        if (!t) throw new Error("source not attached");
        post({ id: m.id, ok: true, profile: profileTable(m.sourceId, t) });
        break;
      }
      case "infer": {
        const profiles = [...tables.keys()].map((sid) => profileTable(sid, tables.get(sid)!));
        post({ id: m.id, ok: true, ...inferModel(profiles, new Map(m.names)) });
        break;
      }
      case "counts":
        post({ id: m.id, ok: true, counts: counts(m.model) });
        break;
      case "rows":
        post({ id: m.id, ok: true, ...entityRows(m.entity, m.model, m.offset, m.limit) });
        break;
      case "pairs":
        post({ id: m.id, ok: true, ...relPairs(m.rel, m.model, m.offset, m.limit) });
        break;
      case "release":
        tables.delete(m.sourceId);
        post({ id: m.id, ok: true });
        break;
    }
  } catch (err) {
    post({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
