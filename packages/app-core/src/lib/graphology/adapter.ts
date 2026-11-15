import Graph from "graphology";

export interface AdapterEdge {
  id: string;
  source: string;
  target: string;
  properties?: Record<string, string>;
}

export interface BuiltGraph {
  graph: Graph;
  /** our edge id -> graphology edge key (identical; kept for clarity) */
  edges: AdapterEdge[];
}

/**
 * Build a Graphology multigraph from board edges. Node keys and edge keys
 * are our own ids, so results map back without a lookup table. Self-loops
 * and parallel edges are kept (multi + allowSelfLoops).
 */
export function buildGraph(ids: string[], edges: AdapterEdge[], directed: boolean): BuiltGraph {
  const graph: Graph = new Graph({ multi: true, allowSelfLoops: true, type: directed ? "directed" : "undirected" });
  for (const id of ids) graph.addNode(id);
  for (const e of edges) {
    if (!graph.hasNode(e.source) || !graph.hasNode(e.target)) continue;
    if (graph.hasEdge(e.id)) continue;
    if (directed) graph.addDirectedEdgeWithKey(e.id, e.source, e.target);
    else graph.addUndirectedEdgeWithKey(e.id, e.source, e.target);
  }
  return { graph, edges };
}

/** Weight of one edge under the chosen property (hop count = 1 when unset). */
export function edgeWeight(e: AdapterEdge | undefined, weightProp: string): number {
  if (!weightProp) return 1;
  const v = parseFloat(e?.properties?.[weightProp] ?? "");
  return Number.isFinite(v) ? Math.max(0, v) : 1;
}

/**
 * Simple (non-multi) graph for weighted algorithms: parallel edges collapse
 * into one edge whose `weight` sums each edge's property weight (plain
 * multiplicity when no property is chosen). Self-loops are kept.
 */
export function buildWeighted(ids: string[], edges: AdapterEdge[], directed: boolean, weightProp: string): Graph {
  const graph: Graph = new Graph({ allowSelfLoops: true, type: directed ? "directed" : "undirected" });
  for (const id of ids) graph.addNode(id);
  const seen = new Set<string>();
  for (const e of edges) {
    if (!graph.hasNode(e.source) || !graph.hasNode(e.target)) continue;
    const key = directed ? `${e.source}>${e.target}` : [e.source, e.target].sort().join(">");
    const w = edgeWeight(e, weightProp);
    if (seen.has(key)) {
      const ek = graph.edge(e.source, e.target);
      if (ek) graph.setEdgeAttribute(ek, "weight", (graph.getEdgeAttribute(ek, "weight") as number) + w);
      continue;
    }
    seen.add(key);
    if (directed) graph.addDirectedEdge(e.source, e.target, { weight: w });
    else graph.addUndirectedEdge(e.source, e.target, { weight: w });
  }
  return graph;
}

/** Relationship properties holding numbers anywhere (weight dropdown options). */
export function numericEdgeProps(edges: AdapterEdge[]): string[] {
  const keys = new Set<string>();
  for (const e of edges) {
    for (const [k, v] of Object.entries(e.properties ?? {})) {
      if (v.trim() !== "" && Number.isFinite(Number(v))) keys.add(k);
    }
  }
  return [...keys].sort();
}
