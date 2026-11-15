/** Algorithm runs: paths, wave, components, communities, cycles, centralities.
 *  Worker-backed execution for supported kinds (path-unweighted, wave, ego,
 *  components, cycles, kcore, bridges) with cancellation; others run async on
 *  the main thread for now (unified result application + non-blocking UI state). */
import { useCallback, useState } from "react";
import { latLng, type GroupInput, type NodeStyle, type Overlay, type Theme } from "@graph-craft/canvas";
import { allShortestPaths, articulationAndBridges, bfsLevels, buildGraph, categorical, egoNetwork, findCycles, heat, kCore, kShortestPaths, normalise, shortestPath } from "../lib/algorithms";
import { cancelAnalysis, runAnalysis, type AnalysisProgress } from "../lib/algorithms/analysisRunner";
import type { AnalysisSummary } from "../lib/algorithms/analysisTypes";
import { betweennessScores, cheapestPath, closenessScores, connectedGroups, degreeCounts, eigenvectorScores, hitsScores, louvainCommunities, pagerankScores } from "../lib/graphology";
import { DEFAULT_ALGO_OPTS, type Algo, type AlgoOpts, type PathMode } from "../panels";
import { splitAlgoGroup } from "../lib/groups";
import { radiusSearch } from "../lib/geo";
import { uid } from "../app/constants";

export function useAlgorithms(p: {
  lite: ReturnType<typeof buildGraph>;
  pathLite: ReturnType<typeof buildGraph>;
  pathEdges: { id: string; source: string; target: string; properties?: Record<string, string> }[];
  visible: { nodes: { id: string; type?: string; properties?: Record<string, string> }[]; edges: { id?: string; source: string; target: string; properties?: Record<string, string> }[] };
  label: (id: string) => string;
  theme: Theme;
  selected: { id: string; label: string; type: string } | null;
  selectionIds?: string[];
  setPanel: (x: "analyze" | "groups") => void;
  pathRel: string[];
  setPathRel: (f: (cur: string[]) => string[]) => void;
}) {
  const [algo, setAlgo] = useState<Algo>("path");
  const [pathMode, setPathMode] = useState<PathMode>("shortest");
  const [pathK, setPathK] = useState(3);
  const [algoOpts, setAlgoOpts] = useState<AlgoOpts>(DEFAULT_ALGO_OPTS);
  const patchOpts = useCallback((patch: Partial<AlgoOpts>) => setAlgoOpts((o) => ({ ...o, ...patch })), []);
  const { directed, weightProp, weightMode, pathMaxHops, avoidSelection } = algoOpts;
  const [ends, setEnds] = useState<{ from?: string; to?: string }>({});
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [algoGroups, setAlgoGroups] = useState<GroupInput[]>([]);
  const [resultKind, setResultKind] = useState<string | null>(null);
  const [nodeStyles, setNodeStyles] = useState<Record<string, NodeStyle>>({});
  const [legendHeat, setLegendHeat] = useState(false);
  const [algoInfo, setAlgoInfo] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [lastAnalysis, setLastAnalysis] = useState<AnalysisSummary | null>(null);

  const clearAlgo = useCallback(() => {
    cancelAnalysis();
    setRunning(false);
    setProgress(null);
    setOverlay(null);
    setAlgoGroups([]);
    setNodeStyles({});
    setResultKind(null);
    setAlgoInfo("");
    setLegendHeat(false);
    setLastAnalysis(null);
  }, []);
  const saveAlgoGroups = () => {
    if (!algoGroups.length) return;
    const fresh = algoGroups.map((g) => ({ ...g, id: uid("g") }));
    p.setPanel("groups");
    clearAlgo();
    setAlgoInfo(`Saved ${fresh.length} ${resultKind ?? "groups"} as groups.`);
    return fresh;
  };
  const saveAlgoGroupAt = (index: number) => {
    const r = splitAlgoGroup(algoGroups, index);
    if (!r) return;
    const fresh = { ...r.saved, id: uid("g") };
    setAlgoGroups(r.rest);
    if (!r.rest.length) setResultKind(null);
    setAlgoInfo(`Saved ${r.saved.name} as a group.`);
    return fresh;
  };
  const fmtScore = (a: Algo, v: number) => (a === "pagerank" || a === "hits" ? v.toFixed(3) : String(Math.round(v * 10) / 10));
  const nodeSpatial = () => {
    const coords: Record<string, [number, number]> = {};
    const types: Record<string, string> = {};
    for (const n of p.visible.nodes) {
      if (n.type) types[n.id] = n.type;
      const ll = latLng(n.properties);
      if (ll) coords[n.id] = ll;
    }
    return { coords, types };
  };
  const runPath = useCallback(
    async (from: string, to: string, over?: { mode?: PathMode; k?: number; opts?: AlgoOpts }) => {
      const mode = over?.mode ?? pathMode;
      const k = over?.k ?? pathK;
      const opts = over?.opts ?? algoOpts;
      const g = p.pathLite;
      setAlgoGroups([]);
      setNodeStyles({});
      setResultKind(null);
      const fi = g.ids.indexOf(from), ti = g.ids.indexOf(to);
      if (fi < 0 || ti < 0) return setAlgoInfo("Both ends must be visible on the canvas.");
      const avoidIds = (p.selectionIds ?? []).filter((id) => id !== from && id !== to);
      const spatial = nodeSpatial();
      if (mode === "shortest" && opts.weightMode === "distance" && (!spatial.coords[from] || !spatial.coords[to])) {
        return setAlgoInfo("Distance routing needs coordinates on both ends.");
      }
      // Offload path search to worker (unweighted constrained, or weighted shortest with constraints)
      setRunning(true); setProgress({ phase: "starting", message: "Finding paths…" });
      setAlgoInfo("Finding paths…");
      const resp = await runAnalysis({
        kind: "path",
        ids: g.ids,
        edges: p.pathEdges,
        nodeCoords: spatial.coords,
        nodeTypes: spatial.types,
        params: { from, to, directed: opts.directed, mode, k, maxHops: opts.pathMaxHops, avoidIds: opts.avoidSelection ? avoidIds : [], weightProp: mode === "shortest" ? opts.weightProp : "", weightMode: mode === "shortest" ? opts.weightMode : "property" },
      }, (pr) => setProgress(pr));
      setRunning(false); setProgress(null);
      if (!resp.ok || resp.cancelled) { if (resp.cancelled) setAlgoInfo("Cancelled."); return; }
      const res = resp.result;
      const paths: { nodes: string[]; edges: string[] }[] = res?.overlay?.paths ?? [];
      setLegendHeat(false);
      if (!paths.length) {
        setOverlay(null);
        const info = `No ${opts.directed ? "directed " : ""}route between ${p.label(from)} and ${p.label(to)}${p.pathRel.length ? " using those relationships" : ""}${opts.avoidSelection && avoidIds.length ? " with avoided nodes" : ""}${opts.pathMaxHops ? ` within ${opts.pathMaxHops} hops` : ""}.`;
        setAlgoInfo(info);
        setLastAnalysis({ kind: "path", params: { ...opts, pathMode: mode, pathK: k, ends: { from, to }, pathRel: p.pathRel }, info, at: Date.now(), stats: res?.stats, limitations: res?.limitations });
        return;
      }
      const all = new Set(paths.flatMap((x) => x.nodes));
      setOverlay({ paths, nodeScale: Object.fromEntries([...all].map((id) => [id, 1.15])) });
      const lens = paths.map((x) => x.edges.length);
      const constraintNote = `${opts.avoidSelection && avoidIds.length ? ` · avoided ${avoidIds.length}` : ""}${opts.pathMaxHops ? ` · ≤${opts.pathMaxHops} hops` : ""}`;
      const cost = (res?.stats as any)?.cost;
      const weighted = mode === "shortest" && (opts.weightMode === "distance" || !!opts.weightProp);
      const costNote = weighted && typeof cost === "number" && Number.isFinite(cost)
        ? opts.weightMode === "distance" ? ` · ${Math.round(cost * 10) / 10} km` : ` · cost ${Math.round(cost * 100) / 100}`
        : "";
      const info = mode === "shortest"
        ? `${lens[0]} hop${lens[0] === 1 ? "" : "s"}${constraintNote}${costNote}: ${paths[0].nodes.map((i) => p.label(i)).join(" → ")}`
        : mode === "all"
          ? `${paths.length} shortest route${paths.length === 1 ? "" : "s"}, ${lens[0]} hop${lens[0] === 1 ? "" : "s"} each${constraintNote}.`
          : `${paths.length} route${paths.length === 1 ? "" : "s"}${constraintNote}: ${lens.join(", ")} hops.`;
      setAlgoInfo(info);
      // Path runs are analysis too: keep the live state replayable.
      setLastAnalysis({ kind: "path", params: { ...opts, pathMode: mode, pathK: k, ends: { from, to }, pathRel: p.pathRel }, info, at: Date.now(), stats: res?.stats, limitations: res?.limitations, result: res });
    },
    [p.pathLite, p.pathEdges, p.visible.nodes, pathMode, pathK, algoOpts, p.pathRel, p.label, p.selectionIds],
  );
  const setEnd = (which: "from" | "to", id: string) => {
    const next = { ...ends, [which]: id };
    setEnds(next);
    setAlgo("path");
    p.setPanel("analyze");
    if (next.from && next.to) runPath(next.from, next.to);
  };
  /** ctrl/cmd-click a node: first pick is From, second is To (a third starts a new pair) */
  const ctrlPick = (id: string) => {
    if (!ends.from || (ends.from && ends.to)) {
      setEnds({ from: id });
      setAlgo("path");
      p.setPanel("analyze");
      setAlgoInfo(`From ${p.label(id)} — ctrl+click a second node for To.`);
    } else {
      setEnd("to", id);
    }
  };
  const runAlgo = () => { void runAlgoAsync(); };
  const runAlgoAsync = async () => {
    try {
      await runAlgoInner();
    } catch (e) {
      setRunning(false); setProgress(null);
      setOverlay(null);
      setAlgoInfo(e instanceof Error ? e.message : "That run failed — try different options.");
    }
  };
  /** Imperative run with explicit inputs (agent path); no React state race. */
  const runAlgoNow = async (kind: Algo, params?: Partial<AlgoOpts>, endsOverride?: { from?: string; to?: string }) => {
    const opts = { ...algoOpts, ...(params ?? {}) } as AlgoOpts;
    const pathEnds = endsOverride ? { ...ends, ...endsOverride } : ends;
    setAlgo(kind);
    if (params) patchOpts(params);
    if (endsOverride) setEnds(pathEnds);
    try {
      await runAlgoInner({ kind, opts, ends: pathEnds });
    } catch (e) {
      setRunning(false); setProgress(null);
      setOverlay(null);
      setAlgoInfo(e instanceof Error ? e.message : "That run failed — try different options.");
    }
  };
  const runAlgoInner = async (over?: { kind?: Algo; opts?: AlgoOpts; ends?: { from?: string; to?: string } }) => {
    const kind = over?.kind ?? algo;
    const opts = over?.opts ?? algoOpts;
    const pathEnds = over?.ends ?? ends;
    const ids = p.lite.ids;
    if (!ids.length) return;
    const dark = p.theme === "dark";
    setLegendHeat(false);
    setAlgoGroups([]);
    setNodeStyles({});
    setResultKind(null);
    if (kind === "path") {
      if (!pathEnds.from || !pathEnds.to) return setAlgoInfo("Pick two ends first: ctrl+click one node, then another.");
      return runPath(pathEnds.from, pathEnds.to, { mode: pathMode, k: pathK, opts });
    }

    const applyAnalysisResult = (res: any) => {
      if (!res || res.ok === false) { setOverlay(null); setAlgoInfo(res?.info || res?.error || "No result."); return; }
      if (res.overlay) setOverlay(res.overlay);
      if (res.groups) setAlgoGroups(res.groups.map((g: any, i: number) => ({ id: `algo-${kind}-${i}`, name: g.name, description: g.description, color: g.color, nodeIds: g.nodeIds })));
      if (res.nodeStyles) setNodeStyles(res.nodeStyles);
      if (typeof res.legendHeat === "boolean") setLegendHeat(res.legendHeat);
      if (res.resultKind !== undefined) setResultKind(res.resultKind);
      if (res.info) setAlgoInfo(res.info);
      // Persist summary + result snapshot for static replay in perspectives
      setLastAnalysis({ kind, params: { ...opts, pathMode, pathK, ends: pathEnds, pathRel: p.pathRel }, info: res.info, at: Date.now(), stats: res.stats, limitations: res.limitations, result: res });
    };

    // Try worker for all supported kinds (unified envelope); fall back to local for unsupported
    setRunning(true); setProgress({ phase: "starting", message: "Running analysis…" });
    setAlgoInfo("Running analysis…");
    const gxEdges = p.visible.edges.map((e, i) => ({ id: e.id ?? `edge-${i}`, source: e.source, target: e.target, properties: e.properties }));
    const spatial = nodeSpatial();
    const params: any = { ...opts, directed: opts.directed, weightProp: opts.weightProp, dark, source: p.selected?.id, km: opts.radiusKm, kinds: opts.radiusKinds };
    const resp = await runAnalysis({ kind, ids, edges: gxEdges, nodeCoords: spatial.coords, nodeTypes: spatial.types, params }, (pr) => setProgress(pr));
    setRunning(false); setProgress(null);
    if (resp.ok && resp.result && !resp.result.unsupported) {
      if (resp.result.ok === false) { setOverlay(null); setAlgoInfo(resp.result.info || "No result."); return; }
      // Ensure labels in info are human-friendly for centralities that may use ids
      const res = { ...resp.result };
      if (!res.info && (kind === "hits")) {
        res.info = "HITS computed (authority = color, hub = size).";
      }
      applyAnalysisResult(res);
      return;
    }
    if (resp.cancelled) { setAlgoInfo("Cancelled."); return; }
    // Local fallback for any unsupported kinds
    setAlgoInfo("Running analysis…");
    if (kind === "radius") {
      const c = spatial.coords[p.selected?.id ?? ""];
      const km = Number(opts.radiusKm);
      if (!c) return setAlgoInfo("Select a node with coordinates as the center.");
      if (!(km > 0)) return setAlgoInfo("Enter a radius in kilometres.");
      const kinds = opts.radiusKinds;
      const mem = radiusSearch({ ids, coords: spatial.coords, types: spatial.types, center: c, km, kinds });
      const inSet = new Set(mem);
      const kindNote = kinds.length ? ` (${kinds.join(", ")})` : "";
      setOverlay({
        nodeColors: Object.fromEntries(ids.map((id) => [id, inSet.has(id) ? categorical(0, dark) : (dark ? "#334155" : "#cbd5e1")])),
        nodeScale: Object.fromEntries(mem.map((id) => [id, 1.15])),
        geoCircles: [{ lat: c[0], lon: c[1], km }],
      });
      setAlgoGroups(mem.length ? [{ id: "algo-radius-0", name: `Within ${km} km`, description: `${mem.length} nodes${kindNote}`, color: categorical(0, dark), nodeIds: mem }] : []);
      setResultKind("radius");
      return setAlgoInfo(`${mem.length} node${mem.length === 1 ? "" : "s"} within ${km} km${kindNote}.`);
    }
    if (kind === "hits") {
      const r = hitsScores(ids, gxEdges, opts.directed, { normalize: opts.normHits, weightProp: opts.weightProp });
      const auth = normalise(ids.map((id) => r.authorities[id] ?? 0));
      const hub = normalise(ids.map((id) => r.hubs[id] ?? 0));
      setOverlay({
        nodeColors: Object.fromEntries(ids.map((id, i) => [id, heat(auth[i])])),
        nodeScale: Object.fromEntries(ids.map((id, i) => [id, 0.8 + hub[i] * 1.3])),
      });
      setLegendHeat(true);
      const rankedH = ids.map((id, i) => [r.authorities[id] ?? 0, i] as const).sort((a, b) => b[0] - a[0]);
      setNodeStyles(Object.fromEntries(rankedH.slice(0, 5).map(([va, i]) => [ids[i], { caption: fmtScore("hits", va) }])));
      const topA = rankedH[0];
      const topH = ids.map((id, i) => [r.hubs[id] ?? 0, i] as const).sort((a, b) => b[0] - a[0])[0];
      return setAlgoInfo(`Top authority: ${p.label(ids[topA[1]])} (${topA[0].toFixed(3)}). Top hub: ${p.label(ids[topH[1]])} (${topH[0].toFixed(3)}).`);
    }
    const map = kind === "pagerank" ? pagerankScores(ids, gxEdges, opts.directed, { alpha: opts.damping, weightProp: opts.weightProp })
      : kind === "betweenness" ? betweennessScores(ids, gxEdges, opts.directed, { normalized: opts.normBetw, weightProp: opts.weightProp })
      : kind === "closeness" ? closenessScores(ids, gxEdges, opts.wassermanFaust)
      : kind === "eigenvector" ? eigenvectorScores(ids, gxEdges, { maxIterations: opts.eigIters, weightProp: opts.weightProp })
      : degreeCounts(ids, gxEdges, opts.directed, { mode: opts.degMode, weightProp: opts.weightProp });
    const score = ids.map((id) => map[id] ?? 0);
    const t = normalise(score);
    setOverlay({ nodeColors: Object.fromEntries(ids.map((id, i) => [id, heat(t[i])])), nodeScale: Object.fromEntries(ids.map((id, i) => [id, 0.8 + t[i] * 1.3])) });
    setLegendHeat(true);
    const ranked = score.map((val, i) => [val, i] as const).sort((a, b) => b[0] - a[0]);
    setNodeStyles(Object.fromEntries(ranked.slice(0, 5).map(([val, i]) => [ids[i], { caption: fmtScore(kind, val) }])));
    const top = ranked.slice(0, 3);
    setAlgoInfo(`Highest: ${top.map(([val, i]) => `${p.label(ids[i])} (${fmtScore(kind, val)})`).join(", ")}`);
  };

  const cancel = useCallback(() => { cancelAnalysis(); setRunning(false); setProgress(null); setAlgoInfo("Cancelled."); }, []);

  const applyResultSnapshot = useCallback((res: any, kind?: string) => {
    if (!res) return;
    if (res.overlay) setOverlay(res.overlay);
    if (res.groups) setAlgoGroups(res.groups.map((g: any, i: number) => ({ id: `algo-${kind || algo}-${i}`, name: g.name, description: g.description, color: g.color, nodeIds: g.nodeIds })));
    if (res.nodeStyles) setNodeStyles(res.nodeStyles);
    if (typeof res.legendHeat === "boolean") setLegendHeat(res.legendHeat);
    if (res.resultKind !== undefined) setResultKind(res.resultKind);
    if (res.info) setAlgoInfo(res.info);
  }, [algo]);

  return {
    algo, setAlgo, pathMode, setPathMode, pathK, setPathK,
    algoOpts, patchOpts, ends, setEnds, overlay, algoGroups, resultKind,
    nodeStyles, legendHeat, algoInfo, running, progress, cancel, lastAnalysis, setLastAnalysis,
    runPath, setEnd, ctrlPick, runAlgo, runAlgoNow, clearAlgo, saveAlgoGroups, saveAlgoGroupAt, applyResultSnapshot,
  };
}

export type AlgorithmsApi = ReturnType<typeof useAlgorithms>;
