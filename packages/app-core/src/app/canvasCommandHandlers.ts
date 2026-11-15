/**
 * Pure helpers behind the canvas MCP command handlers: serializable state
 * snapshots and selection/camera primitives. Kept separate so the handler
 * registry stays readable and under the repo's file-size rule.
 */
import type { AnalysisSnapshot, SceneQuery, SceneSnapshot } from "../canvasCommands";
import { GROUP_PREFIX } from "./constants";
import type { CanvasMcpDeps } from "./useCanvasMcpCommands";

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

export const cleanIds = (ids: string[]) =>
  [...new Set(ids.filter((id) => id && !id.startsWith(GROUP_PREFIX)))];

export function analysisOf(p: CanvasMcpDeps): AnalysisSnapshot {
  const a = p.algo;
  return {
    kind: a.algo,
    running: a.running,
    progress: a.progress,
    info: a.algoInfo,
    resultKind: a.resultKind,
    params: { ...a.algoOpts, pathMode: a.pathMode, pathK: a.pathK, ends: a.ends, pathRel: p.pathRel },
    ends: a.ends,
    overlay: a.overlay,
    groups: a.algoGroups.map((g) => ({ id: g.id, name: g.name, description: g.description, color: g.color, nodeIds: g.nodeIds })),
    nodeStyles: a.nodeStyles,
    last: a.lastAnalysis
      ? {
        kind: a.lastAnalysis.kind,
        info: a.lastAnalysis.info,
        at: a.lastAnalysis.at,
        stats: a.lastAnalysis.stats,
        limitations: a.lastAnalysis.limitations,
        hasResult: !!(a.lastAnalysis as { result?: unknown }).result,
      }
      : null,
  };
}

export function fitIds(scene: CanvasMcpDeps["scene"], ids: string[]) {
  const pts = Object.values(scene.graph.current?.getPositions(ids) ?? {});
  if (!pts.length) return scene.graph.current?.fit();
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  const pad = 80;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  scene.graph.current?.fitRect(x0, y0, Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...ys) - Math.min(...ys) + pad * 2);
}

/** Set both the engine selection and the React selection (they do not echo). */
export function selectInApp(p: CanvasMcpDeps, ids: string[]): string[] {
  const clean = cleanIds(ids);
  p.scene.graph.current?.setSelection(clean);
  p.scene.setSel(new Set(clean));
  const node = clean.length ? p.scene.nodes.find((n) => n.id === clean[0]) : undefined;
  p.scene.setSelected(node ? { id: node.id, label: p.derived.label(node.id), type: node.cat } : null);
  return clean;
}

export function sceneOf(p: CanvasMcpDeps, input?: SceneQuery): SceneSnapshot {
  const q = input ?? {};
  const limit = Math.max(1, Math.min(5000, q.limit ?? 500));
  const offset = Math.max(0, q.offset ?? 0);
  const byId = new Map(p.scene.nodes.map((n) => [n.id, n]));
  const positions = q.includePositions ? p.scene.graph.current?.getPositions(p.scene.ids) ?? {} : {};
  const lite = p.derived.lite;
  const degreeOf = (id: string) => {
    const i = lite.ids.indexOf(id);
    return i >= 0 ? lite.und[i].length : undefined;
  };
  const nodes = p.scene.ids.slice(offset, offset + limit).map((id) => {
    const n = byId.get(id);
    const pos = positions[id];
    return {
      id,
      label: p.derived.label(id),
      cat: n?.cat ?? "Node",
      ...(n?.labels ? { labels: n.labels } : {}),
      degree: degreeOf(id),
      ...(q.includeProps ? { props: n?.props ?? {} } : {}),
      ...(pos ? { x: pos.x, y: pos.y } : {}),
    };
  });
  const edges = p.derived.derived.edges.slice(offset, offset + limit).map((e) => {
    const link = q.includeProps
      ? p.scene.links.find((l) => l.source === e.source && l.target === e.target && l.pred === e.label)
      : undefined;
    return {
      source: e.source,
      target: e.target,
      pred: e.label ?? "",
      ...(link?.facets ? { facets: link.facets } : {}),
    };
  });
  return {
    nodes,
    edges,
    totalNodes: p.scene.ids.length,
    totalEdges: p.derived.derived.edges.length,
    truncated: p.scene.ids.length > offset + limit || p.derived.derived.edges.length > offset + limit,
  };
}

export function viewStateOf(p: CanvasMcpDeps) {
  return {
    layout: p.ui.layout,
    basemap: p.ui.basemap,
    hops: p.ui.hops,
    hideOthers: p.ui.hideOthers,
    hiddenTypes: p.ui.hiddenTypes,
    hiddenRel: p.ui.hiddenRel,
    style: p.ui.style,
    relStyle: p.ui.relStyle,
    paletteOffset: p.ui.paletteOffset,
    selection: [...p.scene.sel],
    view: p.scene.graph.current?.getView() ?? null,
    viewport: p.scene.graph.current
      ? { size: p.scene.graph.current.viewportSize(), visible: p.scene.graph.current.visibleIds() }
      : null,
    theme: p.theme.theme,
    themeChoice: p.theme.themeChoice,
    accent: p.theme.accent,
    panel: p.theme.panel,
    notes: p.notes,
    pathRel: p.pathRel,
    time: p.derived.time,
    perspective: p.scenesApi.sceneName || null,
    groups: p.groups.groups.length,
    analysis: { kind: p.algo.algo, running: p.algo.running, resultKind: p.algo.resultKind, info: p.algo.algoInfo },
  };
}
