// Near-natural-language pattern search: "Person acted_in Movie", "Tom Hanks Movie", "Movie released 1999".
// Parsing and wildcard expansion are backend-neutral; compiling a Pattern to a
// query string is per-backend (GraphStore.search).
import { EDGE, type SchemaEdge, type SchemaView } from "../store";

export type Filter = { pred?: string; text: string; exact?: boolean };
export type Slot = { type?: string; filters: Filter[] };
export type Pattern = { slots: Slot[]; hops: { pred: string; dir: "out" | "in" }[] };
type Item = { k: "type" | "rel" | "prop" | "val"; name: string };

const STOP = new Set(["with", "and", "the", "of", "by", "a", "an", "in", "to"]);
export const norm = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/(?<=\w{3})s$/, "");

export const vocabTerms = (v: SchemaView) => [
  ...v.types.map((name) => ({ k: "type" as const, name })),
  ...v.props.filter((p) => p.type === EDGE).map((p) => ({ k: "rel" as const, name: p.name })),
  ...v.props.filter((p) => p.type !== EDGE).map((p) => ({ k: "prop" as const, name: p.name })),
];

function items(input: string, v: SchemaView): Item[] {
  const words = input.match(/"[^"]*"|\S+/g) ?? [], terms = vocabTerms(v), out: Item[] = [];
  let buf: string[] = [];
  const flush = () => { if (buf.length) out.push({ k: "val", name: buf.join(" ") }); buf = []; };
  for (let i = 0; i < words.length;) {
    if (words[i].startsWith('"')) { flush(); out.push({ k: "val", name: words[i].replace(/"/g, "") }); i++; continue; }
    let hit: { n: number; t: Item } | null = null;
    for (let n = Math.min(4, words.length - i); n >= 1 && !hit; n--) {
      const key = norm(words.slice(i, i + n).join(" ")), t = terms.find((t) => norm(t.name) === key);
      if (t) hit = { n, t };
    }
    if (hit) { flush(); out.push(hit.t); i += hit.n; }
    else { if (!STOP.has(words[i].toLowerCase()) || buf.length) buf.push(words[i]); i++; }
  }
  flush();
  return out;
}

function dir(a: Slot, b: Slot, pred: string, v: SchemaView, force?: "out" | "in"): "out" | "in" | null {
  const m = (s?: string, d?: string) => v.edges.filter((e) => e.pred === pred && (!s || e.src === s) && (!d || e.dst === d));
  let es: SchemaEdge[] = [], d: "out" | "in" = "out";
  for (const x of force ? [force] : (["out", "in"] as const)) { es = x === "out" ? m(a.type, b.type) : m(b.type, a.type); d = x; if (es.length) break; }
  if (!es.length) return null;
  const src = new Set(es.map((e) => e.src)), dst = new Set(es.map((e) => e.dst));
  const [x, y] = d === "out" ? [a, b] : [b, a];
  if (!x.type && src.size === 1) x.type = [...src][0];
  if (!y.type && dst.size === 1) y.type = [...dst][0];
  return d;
}

/** Relationship types that can connect two (possibly unknown) categories, in either direction. */
export const between = (a: string | undefined, b: string | undefined, v: SchemaView) =>
  [...new Set(v.edges.filter((e) => ((!a || e.src === a) && (!b || e.dst === b)) || ((!b || e.src === b) && (!a || e.dst === a))).map((e) => e.pred))];

/**
 * Turns node slots + relationships (null = (any) relationship) into concrete patterns.
 * Wildcards are expanded hop by hop against the sampled graph, so categories and directions are inferred
 * as we go and impossible permutations are dropped (Bloom hides these too).
 */
export function build(slots: Slot[], rels: (string | null)[], forced: ("out" | "in" | undefined)[], v: SchemaView): Pattern[] {
  if (!slots.length) return [];
  let states: Pattern[] = [{ slots: slots.map((x) => ({ ...x, filters: [...x.filters] })), hops: [] }];
  for (let i = 0; i < rels.length; i++) {
    const next: Pattern[] = [];
    for (const st of states) {
      const cands = rels[i] ? [rels[i]!] : between(st.slots[i].type, st.slots[i + 1]?.type, v);
      for (const pred of cands) {
        const s = st.slots.map((x) => ({ ...x, filters: [...x.filters] })), d = dir(s[i], s[i + 1], pred, v, forced[i]);
        if (d) next.push({ slots: s, hops: [...st.hops, { pred, dir: d }] });
      }
    }
    states = next.slice(0, 40);
  }
  return states;
}

function parseWith(input: string, v: SchemaView, split: boolean): Pattern[] {
  const slots: Slot[] = [], rels: (string | null)[] = [];
  let rel: string | null = null, need = false, prop: string | undefined;
  const cur = () => slots[slots.length - 1] as Slot | undefined;
  const add = (s: Slot) => { if (cur()) rels.push(rel); slots.push(s); rel = null; need = false; };
  for (const it of items(input, v)) {
    if (it.k === "type") { const c = cur(); if (c && !c.type && !need && !(split && c.filters.length)) c.type = it.name; else add({ type: it.name, filters: [] }); }
    else if (it.k === "val") { if (!cur() || need) add({ filters: [] }); cur()!.filters.push({ pred: prop, text: it.name }); prop = undefined; }
    else if (it.k === "prop") prop = it.name;
    else { if (!cur()) add({ filters: [] }); rel = it.name; need = true; }
  }
  if (need) add({ filters: [] });
  return build(slots, rels, [], v);
}

/** Parse a structural pattern such as `(any)-(any)-(any)` or
 *  `(Person)-[:ACTED_IN]->(Movie)`. Returns [] when the text is ordinary
 *  natural-language search, so the caller can fall back. */
function parseStructural(input: string, v: SchemaView): Pattern[] {
  const nodes = [...input.matchAll(/\(([^()]*)\)/g)];
  if (nodes.length < 2) return [];
  const typeOf = (raw: string): string | undefined | false => {
    const s = raw.trim().replace(/^:/, "");
    if (!s || /^(any|\*)$/i.test(s)) return undefined;
    const hit = v.types.find((t) => norm(t) === norm(s));
    return hit ?? false;
  };
  const slots: Slot[] = [];
  for (const n of nodes) {
    const t = typeOf(n[1]);
    if (t === false) return [];
    slots.push({ type: t, filters: [] });
  }
  const rels: (string | null)[] = [], forced: ("out" | "in" | undefined)[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i].index! + nodes[i][0].length;
    const to = nodes[i + 1].index!;
    const gap = input.slice(from, to);
    const m = gap.match(/\[\s*:?\s*([^\]]*?)\s*\]/);
    const pred = m?.[1]?.trim() ?? "";
    rels.push(!pred || /^(any|\*)$/i.test(pred) ? null : pred);
    forced.push(gap.includes("<-") ? "in" : gap.includes("->") ? "out" : undefined);
  }
  return build(slots, rels, forced, v);
}


/** Looser form for people: `(tom cruise)-(acted_in)-movies`. A parenthesised
 *  or bare term that is not a schema type becomes a text filter; a term that
 *  matches a relationship type becomes the hop. */
function parseHyphenPattern(input: string, v: SchemaView): Pattern[] {
  if (!/[()]/.test(input) || !input.includes("-")) return [];
  const words = input.split(/\s*-\s*/).map((x) => x.trim()).filter(Boolean);
  if (nodesCount(words) < 2) return [];
  const slots: Slot[] = [], rels: (string | null)[] = [], forced: ("out" | "in" | undefined)[] = [];
  for (const raw of words) {
    const inner = raw.replace(/^\(/, "").replace(/\)$/, "").replace(/^\[/, "").replace(/\]$/, "").trim();
    const t = inner.replace(/^:/, "");
    const rel = v.props.find((x) => x.type === EDGE && norm(x.name) === norm(t));
    const type = v.types.find((x) => norm(x) === norm(t));
    const dir = raw.includes("<-") ? "in" : raw.includes("->") ? "out" : undefined;
    if (rel && slots.length === rels.length + 1) { rels.push(rel.name); forced.push(dir); continue; }
    if (type) slots.push({ type, filters: [] });
    else if (!t || /^(any|\*)$/i.test(t)) slots.push({ filters: [] });
    else slots.push({ filters: [{ text: inner }] });
  }
  return rels.length === slots.length - 1 ? build(slots, rels, forced, v) : [];
}
function nodesCount(words: string[]): number {
  return words.filter((w) => /^\(|\)$/.test(w) || /^[^(\[]/.test(w)).length;
}

/** A type after a bare value is ambiguous ("Tom Hanks Movie"): try it as a new connected node first, then as that node's type. */
export const parse = (input: string, v: SchemaView): Pattern[] => {
  const structural = parseStructural(input, v);
  if (structural.length) return structural;
  const loose = parseHyphenPattern(input, v);
  if (loose.length) return loose;
  return [...parseWith(input, v, true), ...parseWith(input, v, false)];
};
