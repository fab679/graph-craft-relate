/**
 * Pure import-model helpers: attribute naming, key suggestions, coercion,
 * validation. Shared by the model canvas, agent proposals, and the worker.
 * Zero runtime imports (direct-testable, worker-safe).
 */
import type { EntityModel, ImportModel, RelModel } from "./types";

const SCALARS = new Set(["string", "int", "float", "bool", "datetime", "geo"]);
const NAME_OK = /^[A-Za-z_][A-Za-z0-9_]*$/;

const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);

/** column name -> camelCase property name. */
export function camelProp(column: string): string {
  const p = words(column).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("");
  return p ? p[0].toLowerCase() + p.slice(1) : column;
}

/** Best identity column: exact `id`, then `*_id`, else none (human decides). */
export function suggestKeyColumn(columns: string[]): string {
  if (columns.includes("id")) return "id";
  const hit = columns.find((c) => /^id$|_id$|[a-z]Id$/i.test(c) && !/^(paid|valid|void)$/i.test(c));
  return hit ?? "";
}

/** One attribute row per column: camelCase name + profiled scalar type. */
export function autoAttrs(columns: { name: string; type: string }[]): { column: string; prop: string; type: string }[] {
  return columns.map((c) => ({ column: c.name, prop: camelProp(c.name) || c.name, type: SCALARS.has(c.type) ? c.type : "" }));
}

/**
 * Coerce a raw cell string to a scalar type. Unparseable values keep their
 * raw text (bulk import never drops data; the loader writes what it gets).
 */
export function coerceImportCell(value: string, type: string): unknown {
  const t = value.trim();
  switch (type) {
    case "int":
      return /^[+-]?\d+$/.test(t) && Number.isSafeInteger(Number(t)) ? Number(t) : value;
    case "float":
      return t !== "" && Number.isFinite(Number(t)) ? Number(t) : value;
    case "bool": {
      const l = t.toLowerCase();
      if (["true", "1", "yes", "y"].includes(l)) return true;
      if (["false", "0", "no", "n"].includes(l)) return false;
      return value;
    }
    case "datetime": {
      const ms = Date.parse(t);
      return Number.isNaN(ms) ? value : new Date(ms).toISOString();
    }
    case "geo": {
      try {
        const o = JSON.parse(t) as { type?: unknown; coordinates?: unknown };
        if (typeof o?.type === "string" && o.type.toLowerCase() === "point" && Array.isArray(o.coordinates)) return t;
      } catch {
        /* fall through to lat,lon */
      }
      const pair = t.split(",").map((x) => Number(x.trim()));
      if (pair.length === 2 && pair.every((n) => Number.isFinite(n)) && Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180) {
        return JSON.stringify({ type: "Point", coordinates: [pair[1], pair[0]] });
      }
      return value;
    }
    default:
      return value;
  }
}

/** Fill canvas positions, ids, and column mirrors (agent proposals arrive sparse). */
export function normalizeImportModel(model: ImportModel): ImportModel {
  return {
    entities: model.entities.map((e, i) => ({
      ...e,
      id: e.id || `entity-${i}`,
      columns: e.attrs?.length ? e.attrs.map((a) => a.column) : e.columns ?? [],
      attrs: e.attrs?.map((a) => ({
        column: a.column ?? "",
        prop: a.prop ?? "",
        type: SCALARS.has(a.type) ? a.type : "",
      })),
      x: e.x ?? 120 + (i % 3) * 280,
      y: e.y ?? 110 + Math.floor(i / 3) * 190,
    })),
    rels: model.rels.map((r, i) => ({ ...r, id: r.id || `rel-${i}` })),
  };
}

/** Blockers that must resolve before preview/import (empty = shippable). */
export function validateImportModel(model: ImportModel): string[] {
  const problems: string[] = [];
  if (!model.entities.length) problems.push("Add at least one node label.");
  const seenIds = new Set<string>();
  for (const e of model.entities) {
    if (e.id && seenIds.has(e.id)) problems.push(`Duplicate entity id "${e.id}".`);
    if (e.id) seenIds.add(e.id);
  }
  const ids = new Set(model.entities.map((e) => e.id));
  for (const e of model.entities) {
    const name = e.label || "unnamed";
    if (!e.label) problems.push(`Node "${name}" needs a label.`);
    if (!e.sourceId) problems.push(`Node "${name}" needs a dataset.`);
    if (!e.key) problems.push(`Node "${name}" needs a key column.`);
    const mapped = e.attrs?.length ? e.attrs.map((a) => a.column) : e.columns;
    if (e.key && !mapped.includes(e.key)) problems.push(`Node "${name}": key column "${e.key}" is not mapped.`);
    const seen = new Set<string>();
    for (const a of e.attrs ?? []) {
      if (!a.prop) { problems.push(`Node "${name}": column "${a.column}" needs a property name or removal.`); continue; }
      if (!NAME_OK.test(a.prop)) problems.push(`Node "${name}": "${a.prop}" is not a valid property name.`);
      if (seen.has(a.prop)) problems.push(`Node "${name}": property "${a.prop}" is mapped twice.`);
      seen.add(a.prop);
      if (a.type && !SCALARS.has(a.type)) problems.push(`Node "${name}": "${a.type}" is not a supported type.`);
    }
  }
  const seenRel = new Set<string>();
  for (const r of model.rels) {
    const name = r.type || "unnamed";
    if (!r.type) problems.push(`Relationship "${name}" needs a type.`);
    if (!ids.has(r.from) || !ids.has(r.to)) problems.push(`Relationship "${name}" needs both ends.`);
    if (!r.via?.sourceId || !r.via?.fromCol || !r.via?.toCol) problems.push(`Relationship "${name}" needs a dataset and both key columns.`);
    if (r.id && seenRel.has(r.id)) problems.push(`Duplicate relationship id "${r.id}".`);
    if (r.id) seenRel.add(r.id);
  }
  return problems;
}
