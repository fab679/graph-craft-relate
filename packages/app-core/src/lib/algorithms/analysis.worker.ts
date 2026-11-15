/// <reference lib="webworker" />
/**
 * Analysis worker: runs graph algorithms off the main thread.
 * Returns a unified AnalysisResult envelope where possible.
 * Heavy sync work still blocks this worker thread, but keeps the UI responsive.
 */
import {
  allShortestPaths,
  articulationAndBridges,
  betweennessChunked,
  bfsLevels,
  buildGraph,
  categorical,
  components,
  egoNetwork,
  findCycles,
  heat,
  kCore,
  kShortestPaths,
  normalise,
  shortestPath,
  weightedShortestPath,
  type PathConstraints,
} from "./algorithms";
import {
  betweennessScores,
  closenessScores,
  connectedGroups,
  degreeCounts,
  eigenvectorScores,
  hitsScores,
  louvainCommunities,
  pagerankScores,
} from "../graphology";
import { haversineKm, radiusSearch } from "../geo";

type RunReq = {
  id: number;
  kind: string;
  ids: string[];
  edges: { id?: string; source: string; target: string; properties?: Record<string, string> }[];
  nodeCoords?: Record<string, [number, number]>;
  nodeTypes?: Record<string, string>;
  params: any;
};

function groupsFromMembers(kind: string, groups: string[][], dark = false) {
  const rank = new Map(groups.map((g, i) => [i, g.length] as const).sort((a, b) => b[1] - a[1]).map(([g], k) => [g, k] as const));
  return groups.map((members, i) => {
    const k = rank.get(i) ?? 0;
    return { name: `${kind} ${k + 1}`, description: `${members.length} nodes`, color: categorical(k, dark), nodeIds: members };
  });
}

async function run(req: RunReq): Promise<any> {
  const { kind, ids, edges, params } = req;
  const g = buildGraph(ids, edges.map((e) => ({ id: e.id, source: e.source, target: e.target })));
  const gxEdges = edges.map((e, i) => ({ id: e.id ?? `edge-${i}`, source: e.source, target: e.target, properties: e.properties }));
  const directed = !!params?.directed;
  const dark = !!params?.dark;

  if (kind === "path") {
    const fi = ids.indexOf(params.from); const ti = ids.indexOf(params.to);
    if (fi < 0 || ti < 0) return { kind, ok: false, info: "Both ends must be visible on the canvas." };
    const avoidNodes = new Set<number>();
    for (const id of params.avoidIds ?? []) { const i = ids.indexOf(id); if (i >= 0 && i !== fi && i !== ti) avoidNodes.add(i); }
    const avoidEdgeIds = new Set<string>();
    const opts: PathConstraints = { directed, maxHops: params.maxHops || 0, avoidNodes, avoidEdges: avoidEdgeIds as any };
    let paths: { nodes: number[]; edges: number[] }[] = [];
    // Weighted shortest path with constraints (worker-backed): by relationship
    // property, or by real-world distance when the caller asks for it.
    const distMode = params.mode === "shortest" && params.weightMode === "distance";
    if (params.mode === "shortest" && (params.weightProp || distMode)) {
      const coords = req.nodeCoords ?? {};
      if (distMode && (!coords[params.from] || !coords[params.to])) {
        return { kind, ok: false, info: "Distance routing needs coordinates on both ends." };
      }
      const wEdges = edges.map((e, i) => {
        const id = e.id ?? `edge-${i}`;
        let weight: number;
        if (distMode) {
          const a = coords[e.source], b = coords[e.target];
          weight = a && b ? haversineKm(a[0], a[1], b[0], b[1]) : Infinity;
        } else {
          const raw = parseFloat((e.properties as any)?.[params.weightProp] ?? "");
          weight = Number.isFinite(raw) ? Math.max(0, raw) : 1;
        }
        return { id, source: e.source, target: e.target, weight };
      });
      const r = weightedShortestPath(ids, wEdges, params.from, params.to, { directed, maxHops: params.maxHops || 0, avoidNodes });
      if (r) return { kind, ok: true, overlay: { paths: [{ nodes: r.nodes, edges: r.edges }], nodeScale: Object.fromEntries(r.nodes.map((id) => [id, 1.15])) }, stats: { pathCount: 1, hops: [r.edges.length], cost: r.cost }, info: distMode ? `${Math.round(r.cost * 10) / 10} km by distance.` : `Cost ${Math.round(r.cost * 100) / 100} by ${params.weightProp}.` };
      return { kind, ok: false, info: params.noPathInfo || "No route found." };
    }
    if (params.mode === "shortest") { const r = shortestPath(g, fi, ti, opts); paths = r ? [r] : []; }
    else if (params.mode === "all") paths = allShortestPaths(g, fi, ti, opts);
    else paths = kShortestPaths(g, fi, ti, params.k || 3, opts);
    const out = paths.map((p) => ({ nodes: p.nodes.map((i) => ids[i]), edges: p.edges.map((i) => g.edgeIds[i]) }));
    if (!out.length) return { kind, ok: false, info: params.noPathInfo || "No route found." };
    return { kind, ok: true, overlay: { paths: out, nodeScale: Object.fromEntries([...new Set(out.flatMap((x) => x.nodes))].map((id) => [id, 1.15])) }, stats: { pathCount: out.length, hops: out.map((p) => p.edges.length) } };
  }
  if (kind === "wave") {
    const si = ids.indexOf(params.source);
    if (si < 0) return { kind, ok: false, info: "Select a node on the canvas first." };
    const lvl = bfsLevels(g, si, directed);
    const levels: Record<string, number> = {};
    let reached = 0, max = 0;
    lvl.forEach((l, i) => { if (l >= 0 && (!params.maxDepth || l <= params.maxDepth)) { levels[ids[i]] = l; reached++; max = Math.max(max, l); } });
    return { kind, ok: true, overlay: { wave: { source: params.source, levels } }, info: `Reaches ${reached} of ${ids.length} nodes within ${max} hops.`, stats: { reached, max } };
  }
  if (kind === "ego") {
    const si = ids.indexOf(params.source);
    if (si < 0) return { kind, ok: false, info: "Select a node on the canvas first." };
    const depth = params.maxDepth || 1;
    const ego = egoNetwork(g, si, depth, directed);
    const members = ego.nodes.map((i) => ids[i]);
    const inSet = new Set(members);
    return {
      kind, ok: true, resultKind: "ego network",
      overlay: { nodeColors: Object.fromEntries(ids.map((id) => [id, inSet.has(id) ? categorical(0, dark) : (dark ? "#334155" : "#cbd5e1")])), nodeScale: Object.fromEntries(members.map((id) => [id, id === params.source ? 1.3 : 1.05])) },
      groups: [{ name: `Ego ${depth}-hop`, description: `${members.length} nodes`, color: categorical(0, dark), nodeIds: members }],
      info: `Ego network (${depth} hop${depth === 1 ? "" : "s"}): ${members.length} node${members.length === 1 ? "" : "s"}.`,
      stats: { depth, count: members.length },
    };
  }
  if (kind === "radius") {
    const km = Number(params.km);
    const c = (req.nodeCoords ?? {})[params.source ?? ""];
    if (!c) return { kind, ok: false, info: "Select a node with coordinates as the center." };
    if (!(km > 0)) return { kind, ok: false, info: "Enter a radius in kilometres." };
    const kinds = Array.isArray(params.kinds) ? params.kinds : [];
    const mem = radiusSearch({ ids, coords: req.nodeCoords ?? {}, types: req.nodeTypes ?? {}, center: c, km, kinds });
    const inSet = new Set(mem);
    const kindNote = kinds.length ? ` (${kinds.join(", ")})` : "";
    return {
      kind, ok: true, resultKind: "radius",
      overlay: {
        nodeColors: Object.fromEntries(ids.map((id) => [id, inSet.has(id) ? categorical(0, dark) : (dark ? "#334155" : "#cbd5e1")])),
        nodeScale: Object.fromEntries(mem.map((id) => [id, 1.15])),
        geoCircles: [{ lat: c[0], lon: c[1], km }],
      },
      groups: mem.length ? [{ name: `Within ${km} km`, description: `${mem.length} nodes${kindNote}`, color: categorical(0, dark), nodeIds: mem }] : [],
      info: `${mem.length} node${mem.length === 1 ? "" : "s"} within ${km} km${kindNote}.`,
      stats: { count: mem.length, km },
    };
  }
  if (kind === "components") {
    const comps = connectedGroups(ids, gxEdges);
    const sizes = comps.map((g) => g.length);
    return { kind, ok: true, resultKind: "components", overlay: {}, groups: groupsFromMembers("Component", comps, dark), info: `${sizes.length} connected components; the largest has ${Math.max(0, ...sizes)} nodes.`, stats: { count: sizes.length, sizes } };
  }
  if (kind === "communities") {
    const r = louvainCommunities(ids, gxEdges, 42, params.resolution || 1);
    const members = new Map<number, string[]>();
    for (const id of ids) { const c = r.communities[id] ?? 0; if (!members.has(c)) members.set(c, []); members.get(c)!.push(id); }
    const groups = [...members.entries()].sort((a, b) => b[1].length - a[1].length).map(([_, mem], k) => ({ name: `Community ${k + 1}`, description: `${mem.length} nodes`, color: categorical(k, dark), nodeIds: mem }));
    return { kind, ok: true, resultKind: "communities", overlay: {}, groups, info: `${r.count} communities (Louvain, modularity ${r.modularity.toFixed(3)}).`, stats: { count: r.count, modularity: r.modularity } };
  }
  if (kind === "cycles") {
    const cyc = findCycles(ids, gxEdges);
    if (!cyc.length) return { kind, ok: false, info: "No directed cycles — following the arrows never loops back." };
    const onCycle = new Set(cyc.flat());
    return { kind, ok: true, resultKind: "cycles", overlay: { nodeScale: Object.fromEntries([...onCycle].map((id) => [id, 1.15])) }, groups: cyc.map((mem, k) => ({ name: `Cycle ${k + 1}`, description: `${mem.length} nodes`, color: categorical(k, dark), nodeIds: mem })), info: `${onCycle.size} node${onCycle.size === 1 ? "" : "s"} on ${cyc.length} directed cycle${cyc.length === 1 ? "" : "s"}.` };
  }
  if (kind === "kcore") {
    const core = kCore(g);
    const t = normalise(core.map((v) => v));
    const ranked = core.map((val, i) => [val, i] as const).sort((a, b) => b[0] - a[0]);
    const maxCore = Math.max(0, ...core);
    return { kind, ok: true, overlay: { nodeColors: Object.fromEntries(ids.map((id, i) => [id, heat(t[i])])), nodeScale: Object.fromEntries(ids.map((id, i) => [id, 0.8 + t[i] * 1.2])) }, legendHeat: true, nodeStyles: Object.fromEntries(ranked.slice(0, 5).map(([val, i]) => [ids[i], { caption: String(val) }])), info: `k-core: max core ${maxCore}; top nodes sit in the densest ${maxCore}-core.`, stats: { maxCore } };
  }
  if (kind === "bridges") {
    const r = articulationAndBridges(g);
    const apArr = r.articulation.map((i) => ids[i]);
    const brArr = r.bridges.map((i) => g.edgeIds[i]).filter(Boolean);
    if (!apArr.length && !brArr.length) return { kind, ok: false, info: "No articulation points or bridges found in the undirected structure." };
    const apSet = new Set(apArr);
    return { kind, ok: true, resultKind: apArr.length ? "articulation points" : null, overlay: { nodeColors: Object.fromEntries(ids.map((id) => [id, apSet.has(id) ? "#ef4444" : (dark ? "#64748b" : "#94a3b8")])), nodeScale: Object.fromEntries(ids.map((id) => [id, apSet.has(id) ? 1.25 : 0.9])), pathEdges: brArr }, groups: apArr.length ? [{ name: "Articulation points", description: `${apArr.length} nodes`, color: "#ef4444", nodeIds: apArr }] : [], info: `${apArr.length} articulation point${apArr.length === 1 ? "" : "s"} and ${brArr.length} bridge${brArr.length === 1 ? "" : "s"} (critical for connectivity).` };
  }
  // Graphology-backed centralities/metrics
  const weightProp = params.weightProp || "";
  if (kind === "pagerank" || kind === "betweenness" || kind === "closeness" || kind === "eigenvector" || kind === "degree") {
    let score: number[];
    let extra: any = {};
    if (kind === "betweenness" && params.progressive !== false) {
      const r = await betweennessChunked(g, {
        maxSources: params.maxSources || 300,
        timeBudgetMs: params.timeBudgetMs || 0,
        chunk: 8,
        onProgress: (p) => (self as any).postMessage({ id: req.id, type: "progress", progress: p }),
      });
      score = r.scores;
      extra = { partial: r.partial, sampledSources: r.used, totalSources: r.total };
      if (params.normBetw) {
        // approximate normalization for undirected: divide by (n-1)(n-2)/2 scale factor relative to Brandes raw/2 used above
        const n = ids.length;
        const denom = n > 2 ? ((n - 1) * (n - 2)) / 2 : 1;
        score = score.map((v) => v / denom);
      }
    } else {
      const map = kind === "pagerank" ? pagerankScores(ids, gxEdges, directed, { alpha: params.damping ?? 0.85, weightProp })
        : kind === "betweenness" ? betweennessScores(ids, gxEdges, directed, { normalized: !!params.normBetw, weightProp })
        : kind === "closeness" ? closenessScores(ids, gxEdges, !!params.wassermanFaust)
        : kind === "eigenvector" ? eigenvectorScores(ids, gxEdges, { maxIterations: params.eigIters ?? 100, weightProp })
        : degreeCounts(ids, gxEdges, directed, { mode: params.degMode || "total", weightProp });
      score = ids.map((id) => (map as any)[id] ?? 0);
    }
    const t = normalise(score);
    const fmt = (v: number) => (kind === "pagerank" ? v.toFixed(3) : String(Math.round(v * 10) / 10));
    const ranked = score.map((val, i) => [val, i] as const).sort((a, b) => b[0] - a[0]);
    const top = ranked.slice(0, 3);
    return { kind, ok: true, overlay: { nodeColors: Object.fromEntries(ids.map((id, i) => [id, heat(t[i])])), nodeScale: Object.fromEntries(ids.map((id, i) => [id, 0.8 + t[i] * 1.3])) }, legendHeat: true, nodeStyles: Object.fromEntries(ranked.slice(0, 5).map(([val, i]) => [ids[i], { caption: fmt(val) }])), info: `Highest: ${top.map(([val, i]) => `${ids[i]} (${fmt(val)})`).join(", ")}${extra.partial ? " (partial, time budget reached)" : ""}`, stats: extra };
  }
  if (kind === "hits") {
    const r = hitsScores(ids, gxEdges, directed, { normalize: params.normHits !== false, weightProp });
    const auth = normalise(ids.map((id) => r.authorities[id] ?? 0));
    const hub = normalise(ids.map((id) => r.hubs[id] ?? 0));
    return { kind, ok: true, overlay: { nodeColors: Object.fromEntries(ids.map((id, i) => [id, heat(auth[i])])), nodeScale: Object.fromEntries(ids.map((id, i) => [id, 0.8 + hub[i] * 1.3])) }, legendHeat: true };
  }
  return { kind, ok: false, unsupported: true, info: "Not available in worker" };
}

self.onmessage = async (e: MessageEvent<RunReq>) => {
  const req = e.data;
  const started = Date.now();
  try {
    (self as any).postMessage({ id: req.id, type: "progress", progress: { phase: "started", message: `Running ${req.kind}…` } });
    const result = await run(req);
    const elapsedMs = Date.now() - started;
    if (result && typeof result === "object") result.stats = { ...(result.stats || {}), elapsedMs };
    (self as any).postMessage({ id: req.id, ok: true, result });
  } catch (err) {
    (self as any).postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : "Analysis failed" });
  }
};


