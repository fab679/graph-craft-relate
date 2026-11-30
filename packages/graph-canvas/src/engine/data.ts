/** Data in/out: setData, groups, overlays, restyling. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { N } from "../model/model";
import { EdgeInput, GroupInput, NodeInput, Overlay } from "../model/types";
import { edgeTypeColors, hex, typeColors, validHex } from "../style/theme";
import { computeLayout, simDriven, syncSim } from "./layouts";
import { applyMode, invalidate } from "./render";

  /* ------------------------------------------------------------ public API */

export function setData(st: EngineState, nodes: NodeInput[], edges: EdgeInput[]) {
    const old = new Map(st.nodes.map((n) => [n.id, n]));
    const index = new Map<string, number>();
    let kept = 0;
    const spread = Math.sqrt(Math.max(1, nodes.length)) * 38;
    st.nodes = nodes.map((n, i) => {
      index.set(n.id, i);
      const o = old.get(n.id);
      let x: number;
      let y: number;
      if (o) {
        kept++;
        x = o.x;
        y = o.y;
      } else if (n.x !== undefined && n.y !== undefined) {
        x = n.x;
        y = n.y;
      } else {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * spread;
        x = Math.cos(a) * d;
        y = Math.sin(a) * d;
      }
      return {
        ...n, x, y, vx: 0, vy: 0, tx: x, ty: y, r: 8, deg: 0, fixed: false, pinned: st.pinnedIds.has(n.id), isNew: !o,
        fc: "#888888", frgb: [0.53, 0.53, 0.53], cc: "#888888", crgb: [0.53, 0.53, 0.53],
      } as N;
    });

    st.edges = [];
    st.edgeIndex = new Map();
    for (const e of edges) {
      const s = index.get(e.source);
      const t = index.get(e.target);
      if (s === undefined || t === undefined) continue;
      const id = e.id ?? `${e.source}>${e.target}#${st.edges.length}`;
      st.edgeIndex.set(id, st.edges.length);
      st.edges.push({ id, s, t, label: e.label, props: e.properties, fc: "#888888", frgb: [0.5, 0.5, 0.5], curve: 0 });
    }
    st.adj = st.nodes.map(() => []);
    const pairs = new Map<number, number[]>();
    st.edges.forEach((e, i) => {
      st.adj[e.s].push(e.t);
      st.adj[e.t].push(e.s);
      st.nodes[e.s].deg++;
      st.nodes[e.t].deg++;
      const key = Math.min(e.s, e.t) * st.nodes.length + Math.max(e.s, e.t);
      const g = pairs.get(key);
      if (g) g.push(i);
      else pairs.set(key, [i]);
    });
    // parallel relationships fan out as arcs
    for (const list of pairs.values()) {
      if (list.length < 2) continue;
      const a = Math.min(st.edges[list[0]].s, st.edges[list[0]].t);
      list.forEach((ei, j) => {
        const e = st.edges[ei];
        e.curve = (j - (list.length - 1) / 2) * 40 * (e.s === a ? 1 : -1);
      });
    }

    const full = kept === 0;
    // pure attribute edits (labels, properties) must not reheat the layout
    const edgeKey = st.edges.map((e) => `${e.id}:${e.s}>${e.t}`).join(",");
    const structural = kept !== nodes.length || old.size !== nodes.length || edgeKey !== st.edgeKey;
    st.edgeKey = edgeKey;
    if (!full) {
      // new nodes without an explicit position start next to a neighbour
      st.nodes.forEach((n, i) => {
        if (!n.isNew || nodes[i].x !== undefined) return;
        const j = st.adj[i].find((q) => !st.nodes[q].isNew);
        if (j === undefined) return;
        n.x = n.tx = st.nodes[j].x + (Math.random() - 0.5) * 80;
        n.y = n.ty = st.nodes[j].y + (Math.random() - 0.5) * 80;
      });
    }
    if (st.layoutKind === "geo" && (full || structural)) {
      // geo.rs: refresh the frame; new anchors teleport to their map spots
      // while existing nodes hold still (fixed = located).
      if (!st.nodes.length) {
        st.geo = null;
        st.geoLocated.clear();
      }
      computeLayout(st, "geo");
      for (const n of st.nodes) {
        const anchor = st.geoLocated.has(n.id);
        if (n.isNew && anchor && !n.pinned) {
          n.x = n.tx;
          n.y = n.ty;
        }
        n.fixed = anchor;
      }
    }
    for (const n of st.nodes) n.isNew = false;

    // selection survives edits
    st.selected = st.selectedId !== null ? index.get(st.selectedId) ?? -1 : -1;
    st.selection = new Set([...st.selectionIds].map((id) => index.get(id)).filter((v): v is number => v !== undefined));
    st.selectedEdge = st.selectedEdgeId !== null ? st.edgeIndex.get(st.selectedEdgeId) ?? -1 : -1;
    st.hover = st.hoverEdge = -1;
    st.pinnedList = st.nodes.flatMap((n, i) => (n.pinned ? [i] : []));
    st.topo++;
    resolveGroups(st);

    if (full) {
      st.alpha = 1;
      st.autoFit = true;
      if (!simDriven(st, st.layoutKind)) computeLayout(st, st.layoutKind);
    } else if (simDriven(st, st.layoutKind) && structural) {
      st.alpha = Math.max(st.alpha, 0.18);
    }
    restyle(st);
    applyMode(st);
    syncSim(st);
  }
export function setGroups(st: EngineState, groups: GroupInput[]) {
    st.groups = groups;
    resolveGroups(st);
    invalidate(st);
  }
export function setOverlay(st: EngineState, o: Overlay | null) {
    if (!o) {
      st.ov = null;
      restyle(st);
      return;
    }
    const idx = new Map(st.nodes.map((n, i) => [n.id, i]));
    const nodeColor = new Map<number, string>();
    const nodeScale = new Map<number, number>();
    for (const [id, c] of Object.entries(o.nodeColors ?? {})) {
      const i = idx.get(id);
      if (i !== undefined) nodeColor.set(i, c);
    }
    for (const [id, s] of Object.entries(o.nodeScale ?? {})) {
      const i = idx.get(id);
      if (i !== undefined) nodeScale.set(i, s);
    }
    let lvl: Int16Array | null = null;
    let lvlMax = 0;
    let source = -1;
    if (o.wave) {
      lvl = new Int16Array(st.nodes.length).fill(-1);
      for (const [id, l] of Object.entries(o.wave.levels)) {
        const i = idx.get(id);
        if (i !== undefined) {
          lvl[i] = l;
          if (l > lvlMax) lvlMax = l;
        }
      }
      source = idx.get(o.wave.source) ?? -1;
    }
    st.ov = {
      nodeColor,
      nodeScale,
      paths: [...(o.pathNodes ? [{ nodes: o.pathNodes, edges: o.pathEdges ?? [] }] : []), ...(o.paths ?? [])].map((p) => ({
        nodes: p.nodes.map((id) => idx.get(id)).filter((v): v is number => v !== undefined),
        edges: p.edges.map((id) => st.edgeIndex.get(id)).filter((v): v is number => v !== undefined),
      })),
      lvl,
      lvlMax,
      source,
      t0: performance.now(),
      geoCircles: o.geoCircles ?? [],
    };
    restyle(st);
  }

export function resolveGroups(st: EngineState) {
    const idx = new Map(st.nodes.map((n, i) => [n.id, i]));
    st.groupIdx = st.groups.map((g) => g.nodeIds.map((id) => idx.get(id)).filter((v): v is number => v !== undefined));
  }

  /* --------------------------------------------------------------- styling */

export function restyle(st: EngineState) {
    st.colorOf = typeColors(st.nodes, st.theme, st.colorOffset);
    const base = st.nodes.length > 1500 ? 3 : st.nodes.length > 400 ? 5 : 9;
    st.nodes.forEach((n, i) => {
      const ov = st.nodeStyles[n.id];
      const ts = st.typeStyles[n.type];
      n.fc = validHex(ov?.color ?? "") ?? validHex(n.color ?? "") ?? validHex(ts?.color ?? "") ?? st.autoNodeColors[n.type] ?? st.colorOf[n.type] ?? "#888888";
      n.frgb = hex(n.fc);
      const oc = validHex(st.ov?.nodeColor.get(i) ?? "");
      n.cc = oc ?? n.fc;
      n.crgb = hex(n.cc);
      n.fi = ov?.icon ?? n.icon ?? ts?.icon;
      n.fm = ov?.image ?? n.image ?? ts?.image;
      n.fcap = ov?.caption ?? n.caption ?? ts?.caption;
      n.nc = st.noteMap[n.id]?.count ?? 0;
      n.nl = st.noteMap[n.id]?.latest;
      let r = base + Math.min(12, Math.sqrt(n.deg) * (base / 3));
      if (n.fm) r = Math.max(r, base * 1.9);
      n.r = r * (st.ov?.nodeScale.get(i) ?? 1);
    });
    // relationship colours
    const ec = edgeTypeColors(st.edges, st.theme, {}, st.colorOffset);
    st.edgesByType = new Map();
    st.edges.forEach((e, i) => {
      const t = e.label ?? "";
      e.fc = validHex(st.edgeTypeStyles[t]?.color ?? "") ?? st.autoEdgeColors[t] ?? ec[t];
      e.frgb = hex(e.fc);
      const g = st.edgesByType.get(t);
      if (g) g.push(i);
      else st.edgesByType.set(t, [i]);
    });
    st.topo++;
    invalidate(st);
  }
