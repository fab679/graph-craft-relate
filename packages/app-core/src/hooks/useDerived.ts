/**
 * Everything computed from scene + drafts + visibility: canvas inputs, the
 * derived (filtered) graph, lite graphs for algorithms, colours, counts.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { edgeTypeColors, resolveAutoColors, typeColors, validHex, type EdgeInput, type GroupInput, type NodeInput, type Theme } from "@graph-craft/canvas";
import { dateKeys, deriveVisible } from "../lib/derive";
import { buildGraph } from "../lib/algorithms";
import { numericEdgeProps } from "../lib/graphology";
import type { TimeState } from "../panels";
import { PALETTE } from "../app/constants";
import type { EdgeEdit, GLink, GNode, NodeEdit, SchemaView } from "../store";
import { inferValueType, strVal } from "../store";

export function useDerived(p: {
  v: SchemaView | null;
  nodes: GNode[];
  links: GLink[];
  nodeEdits: Record<string, NodeEdit>;
  edgeEdits: Record<string, EdgeEdit>;
  posVer: number;
  style: Record<string, { color?: string; icon?: string; caption?: string; imageProp?: string }>;
  relStyle: Record<string, { color?: string }>;
  hiddenTypes: string[];
  hiddenRel: string[];
  groups: GroupInput[];
  collapsed: Record<string, { x: number; y: number }>;
  groupVis: Record<string, "shown" | "bubbleOff" | "hidden">;
  pathRel: string[];
  theme: Theme;
  paletteOffset?: number;
  colorSlots?: { n: Record<string, number>; e: Record<string, number> };
}) {
  const [time, setTime] = useState<TimeState>({ on: false, key: "", from: 0, to: 0 });
  const [playing, setPlaying] = useState(false);

  const effectiveProps = (n: GNode): Record<string, any> => {
    const e = p.nodeEdits[n.id];
    if (!e) return n.props;
    const out = { ...n.props };
    for (const k of e.del) delete out[k];
    return { ...out, ...e.set };
  };
  const caption = (n: GNode) => {
    const P = effectiveProps(n);
    return strVal(P[p.style[n.cat]?.caption ?? ""] ?? P.name ?? P.title ?? P.label ?? Object.values(P)[0] ?? n.id);
  };
  const propTypeOf = (key: string, val: unknown): string =>
    p.v?.props.find((x) => x.name === key)?.type ?? inferValueType([val]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nodeInputs = useMemo<NodeInput[]>(() => p.nodes.map((n) => {
    const P = effectiveProps(n);
    const imgProp = p.style[n.cat]?.imageProp;
    const raw = imgProp ? [P[imgProp]].flat()[0] : undefined;
    const image = typeof raw === "string" && /^(https?:|data:|blob:|\/)/.test(raw.trim()) ? raw.trim() : undefined;
    return {
      id: n.id, label: caption(n), type: n.cat, x: n.x, y: n.y, image,
      properties: Object.fromEntries(Object.entries(P).map(([k, val]) => [k, strVal(val)])),
    };
  }), [p.nodes, p.style, p.posVer, p.nodeEdits]);
  const edgeInputs = useMemo<EdgeInput[]>(() => {
    const seen = new Map<string, number>();
    return p.links.map((l) => {
      const base = `${l.source}|${l.pred}|${l.target}`;
      const k = seen.get(base) ?? 0;
      seen.set(base, k + 1);
      const f = p.edgeEdits[`${l.source}|${l.pred}|${l.target}`]?.facets ?? l.facets;
      return {
        id: k ? `${base}|${k}` : base, source: l.source, target: l.target, label: l.pred,
        properties: f ? Object.fromEntries(Object.entries(f).map(([fk, val]) => [fk, strVal(val)])) : undefined,
      };
    });
  }, [p.links, p.edgeEdits]);
  const edgeById = useMemo(() => new Map(edgeInputs.map((e) => [e.id, e])), [edgeInputs]);
  const timeKeys = useMemo(() => dateKeys(nodeInputs, edgeInputs), [nodeInputs, edgeInputs]);
  useEffect(() => {
    if (!timeKeys.length) {
      if (time.key) setTime({ on: false, key: "", from: 0, to: 0 });
      return;
    }
    if (!timeKeys.find((k) => k.key === time.key)) setTime({ on: false, key: timeKeys[0].key, from: timeKeys[0].min, to: timeKeys[0].max });
  }, [timeKeys]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!playing) return;
    const dk = timeKeys.find((k) => k.key === time.key);
    if (!dk) return;
    const id = setInterval(
      () =>
        setTime((t) => {
          const span = t.to - t.from;
          let from = t.from + (dk.max - dk.min) * 0.02;
          let to = t.to + (dk.max - dk.min) * 0.02;
          if (to > dk.max) {
            from = dk.min;
            to = dk.min + span;
          }
          return { ...t, on: true, from, to };
        }),
      140,
    );
    return () => clearInterval(id);
  }, [playing, timeKeys, time.key]);
  const hiddenGroupIds = useMemo(() => Object.keys(p.groupVis).filter((id) => p.groupVis[id] === "hidden"), [p.groupVis]);
  const bubbledGroups = useMemo(() => p.groups.filter((g) => (p.groupVis[g.id] ?? "shown") === "shown"), [p.groups, p.groupVis]);
  const derived = useMemo(
    () => deriveVisible(nodeInputs, edgeInputs, {
      hiddenTypes: p.hiddenTypes, hiddenRel: p.hiddenRel, hiddenGroups: hiddenGroupIds, groups: p.groups, collapsed: p.collapsed,
      time: time.on && time.key ? { key: time.key, from: time.from, to: time.to } : null,
    }),
    [nodeInputs, edgeInputs, p.groups, p.collapsed, p.hiddenTypes, p.hiddenRel, hiddenGroupIds, time.on, time.key, time.from, time.to], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lite = useMemo(() => buildGraph(derived.nodes.map((n) => n.id), derived.edges), [derived]);
  const pathLite = useMemo(
    () => (p.pathRel.length ? buildGraph(derived.nodes.map((n) => n.id), derived.edges.filter((e) => p.pathRel.includes(e.label ?? ""))) : lite),
    [lite, derived, p.pathRel],
  );
  const pathEdges = useMemo(
    () => derived.edges.filter((e) => !p.pathRel.length || p.pathRel.includes(e.label ?? "")).map((e, i) => ({ id: e.id ?? `edge-${i}`, source: e.source, target: e.target, properties: e.properties })),
    [derived, p.pathRel],
  );
  const weightOptions = useMemo(() => numericEdgeProps(pathEdges), [pathEdges]);
  const palette = useMemo(() => typeColors(nodeInputs, p.theme, p.paletteOffset ?? 0), [nodeInputs, p.theme, p.paletteOffset]);
  const autoNode = useMemo(
    () => resolveAutoColors(p.colorSlots?.n, p.paletteOffset ?? 0, p.theme, "node"),
    [p.colorSlots, p.paletteOffset, p.theme],
  );
  const autoEdge = useMemo(
    () => resolveAutoColors(p.colorSlots?.e, p.paletteOffset ?? 0, p.theme, "edge"),
    [p.colorSlots, p.paletteOffset, p.theme],
  );
  const relColors = useMemo(() => {
    const out = { ...edgeTypeColors(edgeInputs, p.theme, p.relStyle, p.paletteOffset ?? 0) };
    for (const [k, v] of Object.entries(autoEdge)) if (!validHex(p.relStyle[k]?.color ?? "")) out[k] = v;
    return out;
  }, [edgeInputs, p.theme, p.relStyle, p.paletteOffset, autoEdge]);
  const typeStyles = useMemo(() => {
    const out: Record<string, { color?: string; icon?: string }> = {};
    for (const [t, s] of Object.entries(p.style)) if (s.color || s.icon) out[t] = { color: s.color, icon: s.icon };
    return out;
  }, [p.style]);
  const color = (c: string) => p.style[c]?.color ?? autoNode[c] ?? palette[c] ?? PALETTE[Math.max(0, p.v?.types.indexOf(c) ?? 0) % PALETTE.length];
  const counts = useMemo(() => {
    const nt: Record<string, number> = {};
    const rt: Record<string, number> = {};
    for (const n of p.nodes) nt[n.cat] = (nt[n.cat] ?? 0) + 1;
    for (const e of p.links) rt[e.pred] = (rt[e.pred] ?? 0) + 1;
    return { nt, rt };
  }, [p.nodes, p.links]);
  const relTypeNames = useMemo(() => Object.keys(counts.rt), [counts]);
  /** schema relationships grouped by predicate for the legend card */
  const relSchema = useMemo(() => {
    const m = new Map<string, { pairs: string[]; edges: { src: string; dst: string }[] }>();
    for (const e of p.v?.edges ?? []) {
      const g = m.get(e.pred) ?? { pairs: [], edges: [] };
      g.pairs.push(`${e.src} → ${e.dst}`);
      g.edges.push({ src: e.src, dst: e.dst });
      m.set(e.pred, g);
    }
    return [...m.entries()].map(([pred, g]) => ({
      pred, n: counts.rt[pred] ?? 0, color: relColors[pred] ?? "#888888",
      title: g.pairs.join(", "), edges: g.edges,
    }));
  }, [p.v, counts, relColors]);
  const label = useCallback((id: string) => derived.nodes.find((n) => n.id === id)?.label ?? nodeInputs.find((n) => n.id === id)?.label ?? id, [derived, nodeInputs]);
  /** live property samples per category for the caption/image pickers */
  const fieldSamples = useCallback((t: string) => {
    const out = new Map<string, { sample: string; count: number; raw?: unknown }>();
    for (const n of p.nodes) {
      if (n.cat !== t) continue;
      for (const [k, val] of Object.entries(n.props)) {
        const e = out.get(k);
        if (e) e.count++;
        else out.set(k, { sample: strVal(val), count: 1, raw: val });
      }
    }
    return out;
  }, [p.nodes]);

  return {
    time, setTime, playing, setPlaying,
    effectiveProps, caption, propTypeOf,
    nodeInputs, edgeInputs, edgeById, timeKeys,
    hiddenGroupIds, bubbledGroups, derived, lite, pathLite, pathEdges, weightOptions,
    palette, relColors, autoNode, autoEdge, typeStyles, color, counts, relTypeNames, relSchema, label, fieldSamples,
  };
}

export type DerivedApi = ReturnType<typeof useDerived>;
