/**
 * Cypher builders for the relate store. Every read projects scalars via
 * elementId()/labels()/properties()/type() so no surface-specific entity
 * encoding can leak in. Writes use UNWIND batches (one statement per batch).
 */
import type { Pattern } from "@graph-craft/core";

/** Backtick-escape a label / relationship / property name. */
export const ident = (s: string) => `\`${s.replace(/`/g, "``")}\``;

/* ------------------------------------------------------------------ schema */

export const Q_LABELS = `MATCH (n) UNWIND labels(n) AS l RETURN DISTINCT l AS label`;
/** Label frequency: the common label is least useful for color/category. */
export const Q_LABEL_COUNTS = `MATCH (n) UNWIND labels(n) AS l RETURN l AS label, count(*) AS n`;
export const Q_RELTYPES = `MATCH ()-[r]->() RETURN DISTINCT type(r) AS t`;
/** Every label of an endpoint, not just labels()[0]: imported Neo4j nodes
 *  carry a common label plus a specific one, and the canvas displays the
 *  specific category. Using only the primary label made the pattern builder
 *  offer no relationships for those categories. */
export const Q_EDGES =
  `MATCH (a)-[r]->(b) ` +
  `UNWIND (CASE WHEN size(labels(a)) = 0 THEN ['Node'] ELSE labels(a) END) AS src ` +
  `UNWIND (CASE WHEN size(labels(b)) = 0 THEN ['Node'] ELSE labels(b) END) AS dst ` +
  `RETURN DISTINCT src, type(r) AS pred, dst LIMIT 4000`;
/** Sampled property maps per label (keys + value samples for type inference). */
export const propsSample = (label: string) =>
  `MATCH (n:${ident(label)}) RETURN properties(n) AS props LIMIT 5`;
/** Index inventory (best effort: tolerated when the engine lacks SHOW INDEXES). */
export const Q_INDEXES = `SHOW INDEXES`;

/* -------------------------------------------------------------------- reads */

export const hydrateNodes = (ids: string[]) => ({
  statement: `MATCH (n) WHERE elementId(n) IN $ids RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props`,
  params: { ids },
});

export const hydrateEdges = (ids: string[]) => ({
  statement: `MATCH (a)-[r]->(b) WHERE elementId(a) IN $ids AND elementId(b) IN $ids RETURN elementId(a) AS s, elementId(b) AS t, type(r) AS pred, properties(r) AS facets`,
  params: { ids },
});

export const neighbors = (id: string, limit: number, only?: { pred: string; back: boolean }) => {
  if (!only) {
    return {
      statement: `MATCH (n)-[r]-(m) WHERE elementId(n) = $id RETURN DISTINCT elementId(m) AS id LIMIT $limit`,
      params: { id, limit },
    };
  }
  const arrow = only.back ? `<-[r:${ident(only.pred)}]-` : `-[r:${ident(only.pred)}]->`;
  return {
    statement: `MATCH (n)${arrow}(m) WHERE elementId(n) = $id RETURN DISTINCT elementId(m) AS id LIMIT $limit`,
    params: { id, limit },
  };
};

// NOTE: shortestPath with inline pattern-WHERE endpoints hangs the engine
// (v1.0.1, validated); bind the endpoints in a first MATCH instead.
export const shortest = (a: string, b: string) => ({
  statement: `MATCH (a), (b) WHERE elementId(a) = $a AND elementId(b) = $b MATCH p = shortestPath((a)-[*..20]-(b)) RETURN [n IN nodes(p) | elementId(n)] AS ids`,
  params: { a, b },
});

export const inspectNode = (id: string) => ({
  statement: `MATCH (n) WHERE elementId(n) = $id RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props`,
  params: { id },
});

export const inspectGroup = (id: string, pred: string, back: boolean) => {
  const arrow = back ? `<-[r:${ident(pred)}]-` : `-[r:${ident(pred)}]->`;
  return {
    statement: `MATCH (n)${arrow}(m) WHERE elementId(n) = $id RETURN elementId(m) AS id, labels(m) AS labels, properties(m) AS props LIMIT 25`,
    params: { id },
  };
};

export const sample = (n: number) => ({
  statement: `MATCH (n) RETURN elementId(n) AS id LIMIT $n`,
  params: { n },
});

export const countAll = () => ({ statement: `MATCH (n) RETURN count(n) AS c`, params: {} });

/**
 * Value suggestions for one property. Strings match begins-with, then
 * contains; numbers/booleans match exactly; empty text lists distinct values.
 */
export function suggest(
  label: string | undefined,
  prop: string,
  type: string,
  text: string,
): { statement: string; params: Record<string, unknown> } | null {
  const node = label ? `(n:${ident(label)})` : `(n)`;
  const key = `n.${ident(prop)}`;
  if (!text) {
    return { statement: `MATCH ${node} WHERE ${key} IS NOT NULL RETURN DISTINCT ${key} AS v LIMIT 8`, params: {} };
  }
  if (type === "string" || !type) {
    const op = text.length >= 2 ? "STARTS WITH" : "CONTAINS";
    return { statement: `MATCH ${node} WHERE ${key} IS NOT NULL AND toLower(toString(${key})) ${op} toLower($t) RETURN DISTINCT ${key} AS v LIMIT 8`, params: { t: text } };
  }
  if ((type === "int" || type === "float") && text.trim() !== "" && !isNaN(+text)) {
    return { statement: `MATCH ${node} WHERE ${key} = $t RETURN DISTINCT ${key} AS v LIMIT 8`, params: { t: +text } };
  }
  if (type === "bool" && (text.trim() === "true" || text.trim() === "false")) {
    return { statement: `MATCH ${node} WHERE ${key} = $t RETURN DISTINCT ${key} AS v LIMIT 8`, params: { t: text.trim() === "true" } };
  }
  return null;
}

/* ------------------------------------------------------------------ search */

/**
 * Compile a backend-neutral Pattern to Cypher. Every slot becomes a labelled
 * node variable; filters become exact matches or CONTAINS text matches over
 * the slot's searchable properties; hops become directed relationships.
 * Returns one id column per slot so the caller can union every matched node.
 */
export function compilePattern(
  p: Pattern,
  searchProps: (type: string | undefined) => string[],
  limit: number,
): { statement: string; params: Record<string, unknown> } {
  const params: Record<string, unknown> = {};
  const matches: string[] = [];
  const wheres: string[] = [];
  p.slots.forEach((s, i) => {
    const v = `n${i}`;
    matches.push(s.type ? `(${v}:${ident(s.type)})` : `(${v})`);
    s.filters.forEach((f, j) => {
      const key = `f${i}_${j}`;
      if (f.pred) {
        if (f.exact) {
          wheres.push(`${v}.${ident(f.pred)} = $${key}`);
          params[key] = coerce(f.text);
        } else {
          wheres.push(`toLower(toString(${v}.${ident(f.pred)})) CONTAINS toLower($${key})`);
          params[key] = f.text;
        }
        return;
      }
      const props = searchProps(s.type);
      if (!props.length) throw new Error(`No searchable property available for "${f.text}"`);
      if (f.exact) {
        wheres.push(`(${props.map((pr) => `${v}.${ident(pr)} = $${key}`).join(" OR ")})`);
        params[key] = coerce(f.text);
      } else {
        wheres.push(`(${props.map((pr) => `toLower(toString(${v}.${ident(pr)})) CONTAINS toLower($${key})`).join(" OR ")})`);
        params[key] = f.text;
      }
    });
  });
  p.hops.forEach((h, i) => {
    const a = `n${i}`, b = `n${i + 1}`;
    matches.push(h.dir === "out" ? `(${a})-[h${i}:${ident(h.pred)}]->(${b})` : `(${a})<-[h${i}:${ident(h.pred)}]-(${b})`);
  });
  if (!p.slots.some((s) => s.type || s.filters.length)) {
    throw new Error("Add a category or a search term");
  }
  const ret = p.slots.map((_, i) => `elementId(n${i}) AS i${i}`).join(", ");
  return {
    statement: `MATCH ${matches.join(", ")}${wheres.length ? ` WHERE ${wheres.join(" AND ")}` : ""} RETURN DISTINCT ${ret} LIMIT ${limit}`,
    params,
  };
}

/** Best-effort typed literal for exact matches (numbers/bools, else string). */
function coerce(text: string): unknown {
  const t = text.trim();
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^-?\d*\.\d+$/.test(t)) return parseFloat(t);
  if (t === "true") return true;
  if (t === "false") return false;
  return text;
}

/* ------------------------------------------------------------------ writes */

export interface NewNodeRow {
  temp: string;
  label: string;
  props: Record<string, unknown>;
}

export const createNodes = (label: string, rows: { temp: string; props: Record<string, unknown> }[]) => ({
  statement: `UNWIND $rows AS row CREATE (n:${ident(label)}) SET n = row.props RETURN row.temp AS temp, elementId(n) AS id`,
  params: { rows },
});

export interface NewEdgeRow {
  s: string;
  t: string;
  facets: Record<string, unknown>;
}

export const createEdges = (pred: string, rows: NewEdgeRow[], withFacets: boolean) => ({
  statement: withFacets
    ? `UNWIND $rows AS row MATCH (a), (b) WHERE elementId(a) = row.s AND elementId(b) = row.t CREATE (a)-[r:${ident(pred)}]->(b) SET r = row.facets`
    : `UNWIND $rows AS row MATCH (a), (b) WHERE elementId(a) = row.s AND elementId(b) = row.t CREATE (a)-[r:${ident(pred)}]->(b)`,
  params: { rows: rows.map((r) => (withFacets ? r : { s: r.s, t: r.t })) },
});

/** One statement per edited node (dynamic REMOVE keys must be rendered statically). */
export const editNode = (id: string, set: Record<string, unknown>, del: string[]) => {
  const sets = Object.keys(set).map((k) => `n.${ident(k)} = $set[${JSON.stringify(k)}]`);
  const removes = del.map((k) => `n.${ident(k)}`).join(", ");
  const clauses = [...(sets.length ? [`SET ${sets.join(", ")}`] : []), ...(removes ? [`REMOVE ${removes}`] : [])];
  return {
    statement: `MATCH (n) WHERE elementId(n) = $id ${clauses.join(" ")}`,
    params: { id, set },
  };
};

export const editEdgeFacets = (s: string, t: string, pred: string, facets: Record<string, unknown>) => ({
  statement: `MATCH (a)-[r:${ident(pred)}]->(b) WHERE elementId(a) = $s AND elementId(b) = $t SET r = $facets`,
  params: { s, t, facets },
});

export const deleteNode = (id: string) => ({
  statement: `MATCH (n) WHERE elementId(n) = $id DETACH DELETE n`,
  params: { id },
});

export const deleteEdge = (s: string, t: string, pred: string) => ({
  statement: `MATCH (a)-[r:${ident(pred)}]->(b) WHERE elementId(a) = $s AND elementId(b) = $t DELETE r`,
  params: { s, t },
});

/** Best-effort range index; tolerated per-statement when the dialect differs. */
export const createIndex = (label: string, prop: string) => ({
  statement: `CREATE INDEX ${ident(`gc_${label}_${prop}`)} IF NOT EXISTS FOR (n:${ident(label)}) ON (n.${ident(prop)})`,
  params: {},
});
