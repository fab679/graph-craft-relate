import { bidirectional } from "graphology-shortest-path/dijkstra";
import { buildGraph, edgeWeight, type AdapterEdge } from "./adapter";

export interface WeightedPath {
  nodes: string[];
  edges: string[];
  cost: number;
}

/**
 * Cheapest route by a relationship property (bidirectional Dijkstra).
 * Returns null when unreachable. Node steps resolve to the lowest-weight
 * edge between each pair (required for parallel relationships).
 */
export function cheapestPath(
  ids: string[],
  edges: AdapterEdge[],
  from: string,
  to: string,
  directed: boolean,
  weightProp: string,
): WeightedPath | null {
  if (from === to) return { nodes: [from], edges: [], cost: 0 };
  const { graph } = buildGraph(ids, edges, directed);
  if (!graph.hasNode(from) || !graph.hasNode(to)) return null;
  const byId = new Map(edges.map((e) => [e.id, e]));
  const nodePath = bidirectional(graph, from, to, (edge) => edgeWeight(byId.get(edge), weightProp));
  if (!nodePath) return null;
  const out: WeightedPath = { nodes: nodePath, edges: [], cost: 0 };
  for (let i = 0; i + 1 < nodePath.length; i++) {
    const a = nodePath[i];
    const b = nodePath[i + 1];
    let best: AdapterEdge | undefined;
    let bestW = Infinity;
    graph.forEachEdge(a, b, (edge) => {
      const e = byId.get(edge);
      const w = edgeWeight(e, weightProp);
      if (w < bestW) {
        bestW = w;
        best = e;
      }
    });
    if (!best) return null;
    out.edges.push(best.id);
    out.cost += bestW;
  }
  return out;
}
