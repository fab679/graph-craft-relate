/** Pure graph algorithms. Node order = order of `ids`; results are index based. */

export interface GraphLite {
  n: number;
  ids: string[];
  edgeIds: string[];
  /** [neighbour, edgeIndex] following edge direction */
  out: [number, number][][];
  /** [neighbour, edgeIndex] ignoring direction */
  und: [number, number][][];
}

export function buildGraph(ids: string[], edges: { id?: string; source: string; target: string }[]): GraphLite {
  const index = new Map(ids.map((id, i) => [id, i]));
  const out: [number, number][][] = ids.map(() => []);
  const und: [number, number][][] = ids.map(() => []);
  const edgeIds: string[] = [];
  for (const e of edges) {
    const s = index.get(e.source);
    const t = index.get(e.target);
    if (s === undefined || t === undefined || s === t) continue;
    const ei = edgeIds.length;
    edgeIds.push(e.id ?? `${e.source}>${e.target}#${ei}`);
    out[s].push([t, ei]);
    und[s].push([t, ei]);
    und[t].push([s, ei]);
  }
  return { n: ids.length, ids, edgeIds, out, und };
}

export type PathConstraints = { directed?: boolean; maxHops?: number; avoidNodes?: Set<number>; avoidEdges?: Set<number> };
function normPathOpts(directedOrOpts?: boolean | PathConstraints, directed?: boolean): Required<Pick<PathConstraints, "directed" | "maxHops">> & { avoidNodes: Set<number>; avoidEdges: Set<number> } {
  if (typeof directedOrOpts === "object" && directedOrOpts) {
    return {
      directed: !!directedOrOpts.directed,
      maxHops: directedOrOpts.maxHops ?? 0,
      avoidNodes: directedOrOpts.avoidNodes ?? new Set(),
      avoidEdges: directedOrOpts.avoidEdges ?? new Set(),
    };
  }
  return { directed: !!(typeof directedOrOpts === "boolean" ? directedOrOpts : directed), maxHops: 0, avoidNodes: new Set(), avoidEdges: new Set() };
}

export function shortestPath(g: GraphLite, from: number, to: number, directedOrOpts: boolean | PathConstraints = false) {
  const o = normPathOpts(directedOrOpts);
  const adj = o.directed ? g.out : g.und;
  const prev = new Int32Array(g.n).fill(-2);
  const prevE = new Int32Array(g.n).fill(-1);
  const dist = new Int32Array(g.n).fill(-1);
  prev[from] = -1; dist[from] = 0;
  const q = [from];
  for (let h = 0; h < q.length && prev[to] === -2; h++) {
    const u = q[h];
    if (o.maxHops > 0 && dist[u] >= o.maxHops) continue;
    for (const [v, ei] of adj[u]) {
      if (prev[v] !== -2) continue;
      if ((o.avoidNodes.has(v) && v !== to) || o.avoidEdges.has(ei)) continue;
      prev[v] = u;
      prevE[v] = ei;
      dist[v] = dist[u] + 1;
      q.push(v);
    }
  }
  if (prev[to] === -2) return null;
  const nodes: number[] = [];
  const edges: number[] = [];
  for (let v = to; v !== -1; v = prev[v]) {
    nodes.push(v);
    if (prevE[v] >= 0) edges.push(prevE[v]);
  }
  return { nodes: nodes.reverse(), edges: edges.reverse() };
}

export interface WeightedEdgeIn { id?: string; source: string; target: string; weight?: number }
/** Weighted shortest path (Dijkstra) with constraints. Assumes non-negative weights. */
export function weightedShortestPath(
  ids: string[],
  edges: WeightedEdgeIn[],
  from: string,
  to: string,
  opts: PathConstraints & { weightByEdgeId?: Map<string, number> } = {},
) {
  const n = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const fi = index.get(from), ti = index.get(to);
  if (fi === undefined || ti === undefined) return null;
  const avoidNodes = opts.avoidNodes ?? new Set<number>();
  const avoidEdges = opts.avoidEdges ?? new Set<number>();
  // build adjacency with (neighbor, edgeIndex, weight, edgeIdIndex)
  const adj: { v: number; ei: number; w: number }[][] = Array.from({ length: n }, () => []);
  const edgeIds: string[] = [];
  for (const e of edges) {
    const s = index.get(e.source), t = index.get(e.target);
    if (s === undefined || t === undefined) continue;
    const ei = edgeIds.length;
    const id = e.id ?? `${e.source}>${e.target}#${ei}`;
    edgeIds.push(id);
    if (avoidEdges.has(id as any)) continue;
    const w = Math.max(0, e.weight ?? opts.weightByEdgeId?.get(id) ?? 1);
    adj[s].push({ v: t, ei, w });
    if (!opts.directed) adj[t].push({ v: s, ei, w });
  }
  const dist = new Float64Array(n).fill(Infinity);
  const hops = new Int32Array(n).fill(0);
  const prev = new Int32Array(n).fill(-2);
  const prevE = new Int32Array(n).fill(-1);
  dist[fi] = 0; prev[fi] = -1;
  // simple binary-heap-free min selection for moderate graphs; sufficient here
  const used = new Uint8Array(n);
  for (let iter = 0; iter < n; iter++) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!used[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u === -1 || best === Infinity) break;
    if (u === ti) break;
    used[u] = 1;
    if (opts.maxHops && hops[u] >= opts.maxHops) continue;
    for (const { v, ei, w } of adj[u]) {
      if ((avoidNodes.has(v) && v !== ti) || avoidEdges.has(edgeIds[ei] as any)) continue;
      const nd = dist[u] + w;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        prevE[v] = ei;
        hops[v] = hops[u] + 1;
      }
    }
  }
  if (prev[ti] === -2) return null;
  const nodes: string[] = [];
  const outEdges: string[] = [];
  for (let v = ti; v !== -1; v = prev[v]) {
    nodes.push(ids[v]);
    if (prevE[v] >= 0) outEdges.push(edgeIds[prevE[v]]);
  }
  return { nodes: nodes.reverse(), edges: outEdges.reverse(), cost: dist[ti] };
}

export function bfsLevels(g: GraphLite, from: number, directed = false) {
  const adj = directed ? g.out : g.und;
  const lvl = new Int16Array(g.n).fill(-1);
  lvl[from] = 0;
  const q = [from];
  for (let h = 0; h < q.length; h++)
    for (const [v] of adj[q[h]])
      if (lvl[v] < 0) {
        lvl[v] = lvl[q[h]] + 1;
        q.push(v);
      }
  return lvl;
}

export function components(g: GraphLite) {
  const comp = new Int32Array(g.n).fill(-1);
  const sizes: number[] = [];
  for (let s = 0; s < g.n; s++) {
    if (comp[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    comp[s] = id;
    const q = [s];
    for (let h = 0; h < q.length; h++) {
      size++;
      for (const [v] of g.und[q[h]])
        if (comp[v] < 0) {
          comp[v] = id;
          q.push(v);
        }
    }
    sizes.push(size);
  }
  return { comp, sizes };
}

export function degree(g: GraphLite) {
  return Array.from({ length: g.n }, (_, i) => g.und[i].length);
}

/**
 * Directed cycles via iterative Tarjan SCC. Returns each cycle as a group of
 * node ids (largest first): multi-node strongly connected components plus
 * self-loops. Parallel edges don't create cycles on their own.
 */
export function findCycles(ids: string[], edges: { source: string; target: string }[]): string[][] {
  const index = new Map(ids.map((id, i) => [id, i]));
  const out: number[][] = ids.map(() => []);
  const looped = new Array<boolean>(ids.length).fill(false);
  for (const e of edges) {
    const s = index.get(e.source);
    const t = index.get(e.target);
    if (s === undefined || t === undefined) continue;
    if (s === t) looped[s] = true;
    else out[s].push(t);
  }
  const disc = new Int32Array(ids.length).fill(-1);
  const low = new Int32Array(ids.length);
  const onStack = new Uint8Array(ids.length);
  const stack: number[] = [];
  const groups: string[][] = [];
  let clock = 0;
  for (let s = 0; s < ids.length; s++) {
    if (disc[s] >= 0) continue;
    const work: [number, number][] = [[s, 0]];
    while (work.length) {
      const [v, ci] = work[work.length - 1];
      if (ci === 0) {
        disc[v] = low[v] = clock++;
        stack.push(v);
        onStack[v] = 1;
      }
      if (ci < out[v].length) {
        work[work.length - 1][1]++;
        const w = out[v][ci];
        if (disc[w] < 0) work.push([w, 0]);
        else if (onStack[w]) low[v] = Math.min(low[v], disc[w]);
      } else {
        work.pop();
        if (work.length) {
          const p = work[work.length - 1][0];
          low[p] = Math.min(low[p], low[v]);
        }
        if (low[v] === disc[v]) {
          const comp: number[] = [];
          let w = -1;
          while (w !== v) {
            w = stack.pop()!;
            onStack[w] = 0;
            comp.push(w);
          }
          if (comp.length > 1 || looped[v]) groups.push(comp.map((i) => ids[i]));
        }
      }
    }
  }
  groups.sort((a, b) => b.length - a.length);
  return groups;
}

export function pageRank(g: GraphLite, iters = 40, d = 0.85) {
  const n = g.n;
  let pr = new Float64Array(n).fill(1 / n);
  for (let it = 0; it < iters; it++) {
    const next = new Float64Array(n).fill((1 - d) / n);
    let dangling = 0;
    for (let i = 0; i < n; i++) {
      const o = g.out[i];
      if (!o.length) dangling += pr[i];
      else for (const [v] of o) next[v] += (d * pr[i]) / o.length;
    }
    const add = (d * dangling) / n;
    for (let i = 0; i < n; i++) next[i] += add;
    pr = next;
  }
  return Array.from(pr);
}

/** Brandes betweenness on the undirected graph; samples sources on big graphs. */
export function betweenness(g: GraphLite, maxSources = 300) {
  const n = g.n;
  const bc = new Float64Array(n);
  const step = Math.max(1, Math.floor(n / maxSources));
  let used = 0;
  for (let s = 0; s < n; s += step) {
    used++;
    const stack: number[] = [];
    const preds: number[][] = Array.from({ length: n }, () => []);
    const sigma = new Float64Array(n);
    const dist = new Int32Array(n).fill(-1);
    sigma[s] = 1;
    dist[s] = 0;
    const q = [s];
    for (let h = 0; h < q.length; h++) {
      const v = q[h];
      stack.push(v);
      for (const [w] of g.und[v]) {
        if (dist[w] < 0) {
          dist[w] = dist[v] + 1;
          q.push(w);
        }
        if (dist[w] === dist[v] + 1) {
          sigma[w] += sigma[v];
          preds[w].push(v);
        }
      }
    }
    const delta = new Float64Array(n);
    while (stack.length) {
      const w = stack.pop()!;
      for (const v of preds[w]) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w]);
      if (w !== s) bc[w] += delta[w];
    }
  }
  const scale = n / (used || 1) / 2;
  return Array.from(bc, (x) => x * scale);
}

/** Async/chunked Brandes betweenness with progress callbacks and optional time budget. */
export async function betweennessChunked(
  g: GraphLite,
  opts: { maxSources?: number; timeBudgetMs?: number; chunk?: number; onProgress?: (p: { phase: string; message?: string; percent?: number }) => void | Promise<void> } = {},
) {
  const n = g.n;
  const maxSources = opts.maxSources ?? 300;
  const chunk = Math.max(1, opts.chunk ?? 8);
  const budget = opts.timeBudgetMs ?? 0;
  const start = Date.now();
  const bc = new Float64Array(n);
  const step = Math.max(1, Math.floor(n / maxSources));
  let used = 0;
  let processed = 0;
  const sources: number[] = [];
  for (let s = 0; s < n; s += step) sources.push(s);
  for (let idx = 0; idx < sources.length; idx++) {
    const s = sources[idx];
    used++;
    const stack: number[] = [];
    const preds: number[][] = Array.from({ length: n }, () => []);
    const sigma = new Float64Array(n);
    const dist = new Int32Array(n).fill(-1);
    sigma[s] = 1; dist[s] = 0;
    const q = [s];
    for (let h = 0; h < q.length; h++) {
      const v = q[h]; stack.push(v);
      for (const [w] of g.und[v]) {
        if (dist[w] < 0) { dist[w] = dist[v] + 1; q.push(w); }
        if (dist[w] === dist[v] + 1) { sigma[w] += sigma[v]; preds[w].push(v); }
      }
    }
    const delta = new Float64Array(n);
    while (stack.length) {
      const w = stack.pop()!;
      for (const v of preds[w]) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w]);
      if (w !== s) bc[w] += delta[w];
    }
    processed++;
    if (budget && Date.now() - start > budget) {
      await opts.onProgress?.({ phase: "partial", message: `Time budget reached (${processed}/${sources.length} sources)`, percent: Math.round((processed / sources.length) * 100) });
      break;
    }
    if (processed % chunk === 0 || processed === sources.length) {
      await opts.onProgress?.({ phase: "running", message: `Betweenness ${processed}/${sources.length} sources`, percent: Math.round((processed / sources.length) * 100) });
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const scale = n / (used || 1) / 2;
  return { scores: Array.from(bc, (x) => x * scale), partial: processed < sources.length, used, total: sources.length };
}

/** Label propagation community detection. Returns community index per node (0 = largest). */
export function communities(g: GraphLite, maxIter = 30) {
  const n = g.n;
  const label = Int32Array.from({ length: n }, (_, i) => i);
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let it = 0; it < maxIter; it++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let changed = false;
    for (const v of order) {
      if (!g.und[v].length) continue;
      const count = new Map<number, number>();
      for (const [u] of g.und[v]) count.set(label[u], (count.get(label[u]) ?? 0) + 1);
      let best = label[v];
      let bc = -1;
      for (const [l, c] of count) if (c > bc || (c === bc && l < best)) [best, bc] = [l, c];
      if (best !== label[v]) {
        label[v] = best;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const size = new Map<number, number>();
  for (const l of label) size.set(l, (size.get(l) ?? 0) + 1);
  const rank = [...size.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);
  const remap = new Map(rank.map((l, i) => [l, i]));
  return { comm: Array.from(label, (l) => remap.get(l)!), sizes: rank.map((l) => size.get(l)!) };
}

/* ------------------------------------------------------------ colour helpers */

const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** 0..1 -> cool blue, amber, hot pink */
export function heat(t: number) {
  const lo: [number, number, number] = [76, 201, 240];
  const mid: [number, number, number] = [249, 199, 79];
  const hi: [number, number, number] = [247, 37, 133];
  const c = t < 0.5 ? mix(lo, mid, t * 2) : mix(mid, hi, (t - 0.5) * 2);
  return toHex(c[0], c[1], c[2]);
}
export const HEAT_GRADIENT = `linear-gradient(90deg, ${heat(0)}, ${heat(0.5)}, ${heat(1)})`;

function hsl(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** distinct categorical colours (golden-angle hues) */
export function categorical(i: number, dark: boolean) {
  return hsl((i * 137.508) % 360, 0.68, dark ? 0.66 : 0.52);
}

export function normalise(values: number[]) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || 1;
  return values.map((v) => (v - lo) / span);
}

/* ------------------------------------------------------------ more path search */

type Path = { nodes: number[]; edges: number[] };

function bfsPath(g: GraphLite, s: number, t: number, directed: boolean, bn: Set<number>, be: Set<number>, maxHops = 0): Path | null {
  const adj = directed ? g.out : g.und;
  const prev = new Int32Array(g.n).fill(-2);
  const prevE = new Int32Array(g.n).fill(-1);
  const dist = new Int32Array(g.n).fill(-1);
  prev[s] = -1; dist[s] = 0;
  const q = [s];
  for (let h = 0; h < q.length && prev[t] === -2; h++) {
    const u = q[h];
    if (maxHops > 0 && dist[u] >= maxHops) continue;
    for (const [v, ei] of adj[u]) {
      if (prev[v] !== -2 || bn.has(v) || be.has(ei)) continue;
      prev[v] = u;
      prevE[v] = ei;
      dist[v] = dist[u] + 1;
      q.push(v);
    }
  }
  if (prev[t] === -2) return null;
  const nodes: number[] = [];
  const edges: number[] = [];
  for (let v = t; v !== -1; v = prev[v]) {
    nodes.push(v);
    if (prevE[v] >= 0) edges.push(prevE[v]);
  }
  return { nodes: nodes.reverse(), edges: edges.reverse() };
}

/** every shortest path (equal length), capped */
export function allShortestPaths(g: GraphLite, from: number, to: number, directedOrOpts: boolean | (PathConstraints & { cap?: number }) = false, capArg = 40): Path[] {
  const o = typeof directedOrOpts === "object" && directedOrOpts ? { ...normPathOpts(directedOrOpts), cap: directedOrOpts.cap ?? capArg } : { ...normPathOpts(directedOrOpts), cap: capArg };
  const adj = o.directed ? g.out : g.und;
  const dist = new Int32Array(g.n).fill(-1);
  dist[from] = 0;
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    const u = q[h];
    if (o.maxHops > 0 && dist[u] >= o.maxHops) continue;
    for (const [v, ei] of adj[u])
      if (dist[v] < 0 && !(o.avoidNodes.has(v) && v !== to) && !o.avoidEdges.has(ei)) {
        dist[v] = dist[u] + 1;
        q.push(v);
      }
  }
  if (dist[to] < 0 || (o.maxHops > 0 && dist[to] > o.maxHops)) return [];
  // predecessors on shortest paths
  const preds: [number, number][][] = Array.from({ length: g.n }, () => []);
  for (let u = 0; u < g.n; u++) if (dist[u] >= 0) for (const [v, ei] of adj[u]) if (dist[v] === dist[u] + 1 && !o.avoidEdges.has(ei) && !(o.avoidNodes.has(v) && v !== to)) preds[v].push([u, ei]);
  const out: Path[] = [];
  const nodes: number[] = [to];
  const edges: number[] = [];
  const walk = (v: number) => {
    if (out.length >= o.cap) return;
    if (v === from) {
      out.push({ nodes: [...nodes].reverse(), edges: [...edges].reverse() });
      return;
    }
    for (const [u, ei] of preds[v]) {
      nodes.push(u);
      edges.push(ei);
      walk(u);
      nodes.pop();
      edges.pop();
    }
  };
  walk(to);
  return out;
}

/** Yen's k shortest simple paths (unweighted) */
export function kShortestPaths(g: GraphLite, from: number, to: number, K: number, directedOrOpts: boolean | PathConstraints = false): Path[] {
  const o = normPathOpts(directedOrOpts);
  const first = bfsPath(g, from, to, o.directed, new Set(o.avoidNodes), new Set(o.avoidEdges), o.maxHops);
  if (!first) return [];
  const A: Path[] = [first];
  const B: Path[] = [];
  const key = (p: Path) => p.edges.join(",");
  for (let k = 1; k < K; k++) {
    const last = A[k - 1];
    for (let i = 0; i < last.nodes.length - 1; i++) {
      const spur = last.nodes[i];
      const rootN = last.nodes.slice(0, i + 1);
      const rootE = last.edges.slice(0, i);
      const be = new Set<number>(o.avoidEdges);
      for (const p of A) if (p.nodes.length > i && p.nodes.slice(0, i + 1).join() === rootN.join()) be.add(p.edges[i]);
      const bn = new Set<number>(o.avoidNodes);
      for (const n of rootN.slice(0, -1)) bn.add(n);
      const sp = bfsPath(g, spur, to, o.directed, bn, be, o.maxHops);
      if (!sp) continue;
      const cand = { nodes: [...rootN.slice(0, -1), ...sp.nodes], edges: [...rootE, ...sp.edges] };
      if (o.maxHops > 0 && cand.edges.length > o.maxHops) continue;
      if (!B.some((b) => key(b) === key(cand)) && !A.some((a) => key(a) === key(cand))) B.push(cand);
    }
    if (!B.length) break;
    B.sort((a, b) => a.edges.length - b.edges.length);
    A.push(B.shift()!);
  }
  return A;
}

/** Nodes within depth hops from source (inclusive), following direction setting. */
export function egoNetwork(g: GraphLite, from: number, depth = 1, directed = false) {
  const adj = directed ? g.out : g.und;
  const lvl = new Int32Array(g.n).fill(-1);
  lvl[from] = 0;
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    const v = q[h];
    if (lvl[v] >= depth) continue;
    for (const [u] of adj[v]) if (lvl[u] < 0) { lvl[u] = lvl[v] + 1; q.push(u); }
  }
  const members = q.filter((i) => lvl[i] >= 0);
  const inSet = new Uint8Array(g.n);
  for (const i of members) inSet[i] = 1;
  const edgeIdxs: number[] = [];
  const seen = new Set<number>();
  for (const i of members) for (const [, ei] of g.und[i]) {
    if (seen.has(ei)) continue;
    const e = edgeEndpoints(g, ei);
    if (e && inSet[e[0]] && inSet[e[1]]) { seen.add(ei); edgeIdxs.push(ei); }
  }
  return { nodes: members, edges: edgeIdxs, levels: Array.from(lvl) };
}

function edgeEndpoints(g: GraphLite, ei: number): [number, number] | null {
  // recover endpoints by scanning undirected adjacency once per call (small helper use)
  for (let i = 0; i < g.n; i++) for (const [v, e] of g.und[i]) if (e === ei && i < v) return [i, v];
  for (let i = 0; i < g.n; i++) for (const [v, e] of g.out[i]) if (e === ei) return [i, v];
  return null;
}

/** k-core decomposition (undirected). Returns core number per node. */
export function kCore(g: GraphLite) {
  const n = g.n;
  const deg = Int32Array.from({ length: n }, (_, i) => g.und[i].length);
  const core = new Int32Array(deg);
  // bucket sort by degree
  let maxD = 0; for (let i = 0; i < n; i++) if (deg[i] > maxD) maxD = deg[i];
  const bin = new Int32Array(maxD + 1);
  for (let i = 0; i < n; i++) bin[deg[i]]++;
  let start = 0;
  for (let d = 0; d <= maxD; d++) { const num = bin[d]; bin[d] = start; start += num; }
  const vert = new Int32Array(n); const pos = new Int32Array(n);
  const cur = Int32Array.from(bin);
  for (let i = 0; i < n; i++) { pos[i] = cur[deg[i]]; vert[pos[i]] = i; cur[deg[i]]++; }
  // restore bin starts
  for (let d = maxD; d > 0; d--) bin[d] = bin[d - 1];
  bin[0] = 0;
  for (let i = 0; i < n; i++) {
    const v = vert[i];
    for (const [u] of g.und[v]) {
      if (deg[u] > deg[v]) {
        const du = deg[u], pu = pos[u], pw = bin[du], w = vert[pw];
        if (u !== w) { pos[u] = pw; pos[w] = pu; vert[pu] = w; vert[pw] = u; }
        bin[du]++; deg[u]--;
      }
    }
  }
  for (let i = 0; i < n; i++) core[i] = deg[i];
  return Array.from(core);
}

/** Bridges and articulation points on the undirected graph (Tarjan). */
export function articulationAndBridges(g: GraphLite) {
  const n = g.n;
  const disc = new Int32Array(n).fill(-1);
  const low = new Int32Array(n).fill(0);
  const parent = new Int32Array(n).fill(-1);
  const ap = new Uint8Array(n);
  const bridges: number[] = [];
  let time = 0;
  // iterative DFS to avoid recursion limits
  for (let s = 0; s < n; s++) {
    if (disc[s] >= 0) continue;
    const st: [number, number, number][] = [[s, 0, 0]]; // node, childCount, iter
    disc[s] = low[s] = time++;
    while (st.length) {
      const top = st[st.length - 1];
      const v = top[0];
      const adj = g.und[v];
      if (top[2] < adj.length) {
        const [u, ei] = adj[top[2]++];
        if (disc[u] < 0) {
          parent[u] = v; top[1]++;
          disc[u] = low[u] = time++;
          st.push([u, 0, 0]);
        } else if (u !== parent[v]) {
          if (disc[u] < low[v]) low[v] = disc[u];
        }
      } else {
        st.pop();
        if (!st.length) {
          if (top[1] > 1) ap[v] = 1;
          break;
        }
        const p = st[st.length - 1][0];
        if (low[v] < low[p]) low[p] = low[v];
        // find edge index between v and p for bridge record
        if (low[v] > disc[p]) {
          for (const [u, ei] of g.und[v]) if (u === p) { bridges.push(ei); break; }
        }
        if (parent[p] !== -1 && low[v] >= disc[p]) ap[p] = 1;
        else if (parent[p] === -1 && st[st.length - 1][1] > 1) ap[p] = 1;
      }
    }
  }
  // root AP handled in loop; clean: ensure roots with >1 DFS children marked
  const aps: number[] = [];
  for (let i = 0; i < n; i++) if (ap[i]) aps.push(i);
  return { articulation: aps, bridges: [...new Set(bridges)] };
}
