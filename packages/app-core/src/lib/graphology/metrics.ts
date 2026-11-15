import louvain from "graphology-communities-louvain";
import { connectedComponents } from "graphology-components";
import betweenness from "graphology-metrics/centrality/betweenness";
import closeness from "graphology-metrics/centrality/closeness";
import eigenvector from "graphology-metrics/centrality/eigenvector";
import hits from "graphology-metrics/centrality/hits";
import pagerank from "graphology-metrics/centrality/pagerank";
import { buildGraph, buildWeighted, edgeWeight, type AdapterEdge } from "./adapter";

export type ScoreMap = Record<string, number>;

function scores(ids: string[], raw: Record<string, number>): ScoreMap {
  const out: ScoreMap = {};
  for (const id of ids) out[id] = raw[id] ?? 0;
  return out;
}

/** Deterministic PRNG (mulberry32) so Louvain stays stable between runs. */
function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface LouvainResult {
  communities: Record<string, number>;
  count: number;
  modularity: number;
}

export function louvainCommunities(ids: string[], edges: AdapterEdge[], seed = 42, resolution = 1): LouvainResult {
  const { graph } = buildGraph(ids, edges, false);
  const out = louvain.detailed(graph, { rng: seededRng(seed), resolution });
  return { communities: out.communities, count: out.count, modularity: out.modularity };
}

export interface CentralityOpts {
  /** relationship property to weigh by ("" = unweighted) */
  weightProp?: string;
}

export function pagerankScores(ids: string[], edges: AdapterEdge[], directed: boolean, opts: CentralityOpts & { alpha?: number } = {}): ScoreMap {
  const { alpha = 0.85, weightProp = "" } = opts;
  if (!weightProp) {
    const { graph } = buildGraph(ids, edges, directed);
    return scores(ids, pagerank(graph, { alpha, getEdgeWeight: null }));
  }
  return scores(ids, pagerank(buildWeighted(ids, edges, directed, weightProp), { alpha, getEdgeWeight: "weight" }));
}

export function betweennessScores(
  ids: string[],
  edges: AdapterEdge[],
  directed: boolean,
  opts: CentralityOpts & { normalized?: boolean } = {},
): ScoreMap {
  const { normalized = false, weightProp = "" } = opts;
  if (!weightProp) {
    const { graph } = buildGraph(ids, edges, directed);
    return scores(ids, betweenness(graph, { normalized }));
  }
  // weighted betweenness reads weights as distances (higher = farther)
  return scores(ids, betweenness(buildWeighted(ids, edges, directed, weightProp), { normalized, getEdgeWeight: "weight" }));
}

export function closenessScores(ids: string[], edges: AdapterEdge[], wassermanFaust = false): ScoreMap {
  const { graph } = buildGraph(ids, edges, false);
  return scores(ids, closeness(graph, { wassermanFaust }));
}

export function eigenvectorScores(ids: string[], edges: AdapterEdge[], opts: CentralityOpts & { maxIterations?: number } = {}): ScoreMap {
  const { maxIterations = 100, weightProp = "" } = opts;
  if (!weightProp) {
    const { graph } = buildGraph(ids, edges, false);
    return scores(ids, eigenvector(graph, { maxIterations }));
  }
  return scores(ids, eigenvector(buildWeighted(ids, edges, false, weightProp), { maxIterations, getEdgeWeight: "weight" }));
}

export interface HitsResult {
  hubs: ScoreMap;
  authorities: ScoreMap;
}

/**
 * HITS hubs + authorities (directed: hubs point at good authorities).
 * Graphology HITS rejects multigraphs, so parallels collapse (see
 * buildWeighted); self-loops are kept.
 */
export function hitsScores(
  ids: string[],
  edges: AdapterEdge[],
  directed: boolean,
  opts: CentralityOpts & { normalize?: boolean } = {},
): HitsResult {
  const { normalize = true, weightProp = "" } = opts;
  const r = hits(buildWeighted(ids, edges, directed, weightProp), { normalize, getEdgeWeight: "weight" });
  return { hubs: scores(ids, r.hubs), authorities: scores(ids, r.authorities) };
}

export type DegreeMode = "in" | "out" | "total";

/**
 * Connection counts (self-loops count twice, as in standard graph theory).
 * With a weight property, sums weights instead (strength). In/out split the
 * directed links; a self-loop adds one to each side.
 */
export function degreeCounts(
  ids: string[],
  edges: AdapterEdge[],
  directed: boolean,
  opts: { mode?: DegreeMode; weightProp?: string } = {},
): ScoreMap {
  const { mode = "total", weightProp = "" } = opts;
  if (directed && mode !== "total") {
    const out: ScoreMap = {};
    for (const id of ids) out[id] = 0;
    for (const e of edges) {
      const s = out[e.source];
      const t = out[e.target];
      if (s === undefined || t === undefined) continue;
      const w = edgeWeight(e, weightProp);
      if (e.source === e.target) {
        out[e.source] = s + w;
        continue;
      }
      if (mode === "out") out[e.source] = s + w;
      else out[e.target] = t + w;
    }
    return out;
  }
  if (!weightProp) {
    const { graph } = buildGraph(ids, edges, directed);
    const out: ScoreMap = {};
    for (const id of ids) out[id] = graph.degree(id);
    return out;
  }
  const g = buildWeighted(ids, edges, directed, weightProp);
  const out: ScoreMap = {};
  for (const id of ids) {
    let s = 0;
    g.forEachEdge(id, (_e, attr, source, target) => {
      s += ((attr.weight as number) ?? 0) * (source === target ? 2 : 1);
    });
    out[id] = s;
  }
  return out;
}

export function connectedGroups(ids: string[], edges: AdapterEdge[]): string[][] {
  const { graph } = buildGraph(ids, edges, false);
  const seen = new Set(graph.nodes());
  const groups = connectedComponents(graph).map((c) => c.filter((id) => seen.has(id)));
  for (const id of ids) {
    if (!seen.has(id)) groups.push([id]);
  }
  return groups;
}
