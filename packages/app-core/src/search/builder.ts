// Step-by-step pattern builder (Bloom-style): (any)/Category - relationship - (any)/Category ...
// The builder only ever offers steps that exist in the sampled graph, so impossible permutations are hidden.
import { EDGE, type SchemaProp, type SchemaView, type SearchCaps } from "../store";
import { build, type Filter, type Pattern, type Slot } from "./parse";

export type NodeTok = { k: "node"; type?: string; filters: Filter[] };
export type RelTok = { k: "rel"; pred: string | null; dir?: "out" | "in" };
export type Tok = NodeTok | RelTok;

/** A pattern can be run once it ends on a node (alternating node, relationship, node, ...). */
export const complete = (t: Tok[]) => t.length > 0 && t[t.length - 1].k === "node";

/** Concrete patterns for the tokens; (any) relationships and categories are expanded against the graph. */
export function toPatterns(toks: Tok[], v: SchemaView): Pattern[] {
  const slots: Slot[] = [], rels: (string | null)[] = [], forced: ("out" | "in" | undefined)[] = [];
  for (const t of toks) {
    if (t.k === "node") slots.push({ type: t.type, filters: t.filters });
    else { rels.push(t.pred); forced.push(t.dir); }
  }
  return slots.length === rels.length + 1 ? build(slots, rels, forced, v) : [];
}

/** Categories the last node can have across all expansions, or null when unconstrained (a bare (any)). */
export function lastTypes(toks: Tok[], v: SchemaView): string[] | null {
  const ps = toPatterns(toks, v), t = new Set<string>();
  let any = false;
  for (const p of ps) { const x = p.slots[p.slots.length - 1].type; if (x) t.add(x); else any = true; }
  return !ps.length || any || !t.size ? null : [...t];
}

/** Categories that can follow a relationship token (or start a pattern). */
export const nextTypes = (toks: Tok[], v: SchemaView): string[] =>
  toks.length ? lastTypes([...toks, { k: "node", filters: [] }], v) ?? v.types : v.types;

/** Relationship choices from the last node, both directions, with the category on the other end. */
export function relOptions(toks: Tok[], v: SchemaView) {
  const T = lastTypes(toks, v), out = new Map<string, { pred: string; dir: "out" | "in"; other: Set<string> }>();
  const put = (pred: string, dir: "out" | "in", other: string) => {
    const k = `${pred}|${dir}`; if (!out.has(k)) out.set(k, { pred, dir, other: new Set() }); out.get(k)!.other.add(other);
  };
  for (const e of v.edges) {
    if (!T || T.includes(e.src)) put(e.pred, "out", e.dst);
    if (!T || T.includes(e.dst)) put(e.pred, "in", e.src);
  }
  return [...out.values()];
}

/** Searchable properties of the given categories (all searchable properties when unconstrained). */
export function propsOf(types: string[] | null, v: SchemaView, caps: SearchCaps): SchemaProp[] {
  return v.props.filter((p) => p.type !== EDGE && caps.searchable(p) && (!types || types.some((t) => !v.fields[t]?.length || v.fields[t].includes(p.name))));
}

/** Bloom matches metadata case-insensitively and by containment of any search token. */
export const match = (name: string, q: string) => {
  const toks = q.toLowerCase().split(/\s+/).filter(Boolean), n = name.toLowerCase().replace(/_/g, " ");
  return !toks.length || toks.some((t) => n.includes(t.replace(/_/g, " ")));
};

/** (category, property) pairs worth asking the database for value suggestions. Most useful indexes first. */
export function valueJobs(types: string[] | null, v: SchemaView, caps: SearchCaps, max = 8): { type?: string; pred: SchemaProp }[] {
  const jobs = (types ?? [undefined]).slice(0, 4).flatMap((type) => propsOf(type ? [type] : null, v, caps).map((pred) => ({ type, pred })));
  return jobs.sort((a, b) => caps.valueRank(a.pred) - caps.valueRank(b.pred)).slice(0, max);
}
