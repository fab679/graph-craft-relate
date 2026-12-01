/**
 * Canvas MCP command registry (the choke point agents drive).
 *
 * Every handler reads the live hook APIs through a ref, so registration is
 * stable across renders and asynchronous commands always see current state.
 * Handlers never bypass what a human click can do: drafts, undo history,
 * confirmations and the schema-review gate all stay in the loop.
 */
import { useEffect, useRef } from "react";
import { LAYOUTS, type GroupInput, type LayoutKind } from "@graph-craft/canvas";
import { registerCanvasCommands, type CanvasCommands } from "../canvasCommands";
import { analysisOf, cleanIds, fitIds, sceneOf, selectInApp, tick, viewStateOf } from "./canvasCommandHandlers";
import { parse } from "../search/parse";
import { ALGOS, DEFAULT_ALGO_OPTS, type Algo, type AlgoOpts } from "../panels";
import { GROUP_PREFIX, MAX_SCENE_NODES, PANEL_TITLES, type Panel } from "./constants";
import type { GraphStore } from "../store";
import type { SceneApi } from "../hooks/useScene";
import type { DerivedApi } from "../hooks/useDerived";
import type { CanvasUiApi } from "../hooks/useCanvasUi";
import type { GroupsApi } from "../hooks/useGroups";
import type { AlgorithmsApi } from "../hooks/useAlgorithms";
import type { DraftsApi, DraftStateApi } from "../hooks/useDrafts";
import type { ScenesApi } from "../hooks/useScenes";
import type { ThemeApi } from "../hooks/useTheme";
import type { useExplorerCommands } from "./useExplorerCommands";

type ExplorerCommands = ReturnType<typeof useExplorerCommands>;

export interface CanvasMcpDeps {
  store: GraphStore;
  scene: SceneApi;
  derived: DerivedApi;
  ui: CanvasUiApi;
  groups: GroupsApi;
  algo: AlgorithmsApi;
  drafts: DraftsApi;
  draftState: DraftStateApi;
  scenesApi: ScenesApi;
  cmds: ExplorerCommands;
  theme: ThemeApi;
  pathRel: string[];
  notes: string;
  setNotes: (n: string) => void;
}

const ALGO_IDS = new Set<string>(ALGOS.map((a) => a.id));
const LAYOUT_IDS = new Set<string>(LAYOUTS.map((l) => l.id));

/** Wait for the React commit after an analysis finishes (the run promise
 * resolves before the state setters flush). Bounded so a hung run still
 * answers; agents can poll get_analysis for long runs. */
async function waitForAnalysis(ref: { current: CanvasMcpDeps }, kind: string, ms = 2500) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const a = ref.current.algo;
    const settling = a.running || a.algoInfo.startsWith("Finding paths") || a.algoInfo.startsWith("Running analysis");
    if (a.algo === kind && !settling) return;
    await tick(16);
  }
}

function buildCommands(ref: { current: CanvasMcpDeps }): Partial<CanvasCommands> {
  const p = () => ref.current;
  const getAnalysis = () => analysisOf(p());

  const listPerspectives = () => p().scenesApi.sceneList.map((s) => ({
    name: s.name,
    ids: s.ids.length,
    version: s.version,
    hasView: !!s.view,
    hasAnalysis: !!s.analysis,
    hasGroups: Array.isArray(s.groups) && s.groups.length > 0,
  }));

  const findPerspective = (name: string) => {
    const s = p().scenesApi.getScene(name);
    if (!s) throw new Error(`unknown_perspective: no perspective named "${name}"`);
    return s;
  };

  return {
    // ---- selection & camera ----
    select: (ids) => selectInApp(p(), ids),
    getSelection: () => p().scene.graph.current?.getSelection() ?? [...p().scene.sel],
    getFocus: async () => {
      const d = p();
      const ids = [...d.scene.sel].filter((id) => !id.startsWith(GROUP_PREFIX));
      const first = ids[0];
      let node: Record<string, unknown> | null = null;
      if (first) {
        const visible = d.scene.nodes.find((n) => n.id === first);
        const insp = !d.store.isTempId(first) ? await d.store.inspect(first).catch(() => null) : null;
        const base = visible ?? insp?.node;
        if (base) {
          const i = d.derived.lite.ids.indexOf(first);
          const neighbors = i >= 0 ? d.derived.lite.und[i].map(([j]) => d.derived.lite.ids[j]) : [];
          node = {
            id: first,
            label: d.derived.label(first),
            caption: d.derived.caption(base),
            cat: base.cat,
            ...(base.labels ? { labels: base.labels } : {}),
            props: insp?.node.props ?? base.props ?? {},
            degree: neighbors.length,
            neighbors,
            groups: (insp?.groups ?? []).map((g) => ({ pred: g.pred, label: g.label, back: g.back, count: g.nodes.length })),
          };
        }
      }
      return {
        selection: ids,
        node,
        analysis: {
          kind: d.algo.algo,
          running: d.algo.running,
          info: d.algo.algoInfo,
          groups: d.algo.algoGroups.map((g) => ({ id: g.id, name: g.name, count: g.nodeIds.length })),
        },
        view: d.scene.graph.current?.getView() ?? null,
        perspective: d.scenesApi.sceneName || null,
        hint: ids.length ? null : "Select or focus a node, then ask again.",
      };
    },
    addToSelection: (ids) => selectInApp(p(), [...p().scene.sel, ...ids]),
    removeFromSelection: (ids) => {
      const drop = new Set(ids);
      return selectInApp(p(), [...p().scene.sel].filter((id) => !drop.has(id)));
    },
    selectAll: () => selectInApp(p(), p().scene.ids),
    focus: (id) => {
      selectInApp(p(), [id]);
      const g = p().scene.graph.current;
      if (g) g.focusNode(id); else fitIds(p().scene, [id]);
    },
    fit: (ids) => { if (ids?.length) fitIds(p().scene, ids); else p().scene.graph.current?.fit(); },
    setView: (v) => p().scene.graph.current?.setView(v),
    getView: () => p().scene.graph.current?.getView() ?? null,
    getScene: (input) => sceneOf(p(), input),
    getViewport: () => {
      const g = p().scene.graph.current;
      return g ? { view: g.getView(), size: g.viewportSize(), visible: g.visibleIds() } : null;
    },
    getViewState: () => viewStateOf(p()),
    setViewFilters: (input) => {
      const d = p(), ui = d.ui;
      if (Array.isArray(input.hiddenTypes)) ui.setHiddenTypes(input.hiddenTypes.map(String));
      if (Array.isArray(input.hiddenRel)) ui.setHiddenRel(input.hiddenRel.map(String));
      if (typeof input.hops === "number") ui.setHops(Math.max(0, Math.min(5, input.hops)));
      if (typeof input.hideOthers === "boolean") ui.setHideOthers(input.hideOthers);
      if (typeof input.basemap === "boolean") ui.setBasemap(input.basemap);
      return { ...viewStateOf(d), ...input };
    },
    getSettings: () => {
      const d = p();
      return {
        theme: d.theme.theme, themeChoice: d.theme.themeChoice, accent: d.theme.accent, panel: d.theme.panel,
        target: d.store.getTarget(), displayName: d.store.displayName, syncLabel: d.store.syncLabel,
        searchLimits: d.scene.cfg,
      };
    },
    setTheme: (theme) => {
      if (theme !== "light" && theme !== "dark" && theme !== "system") throw new Error(`invalid_theme: ${theme}`);
      p().theme.setTheme(theme);
      return { theme, accent: p().theme.accent };
    },
    setAccent: (accent) => {
      if (accent !== "indigo" && accent !== "forest" && accent !== "sunset") throw new Error(`invalid_accent: ${accent}`);
      p().theme.pickAccent(accent);
      return { theme: p().theme.theme, accent };
    },
    setSearchLimits: (input) => {
      const limit = Math.max(10, Math.min(MAX_SCENE_NODES, Math.round(Number(input?.limit) || p().scene.cfg.limit)));
      const per = Math.max(1, Math.min(100, Math.round(Number(input?.per) || 15)));
      p().scene.setCfg((c) => ({ ...c, limit, per }));
      return { limit, per };
    },
    getAlgorithmCatalog: () => ({
      algorithms: ALGOS.map((a) => ({ id: a.id, label: a.label, note: a.note })),
      defaults: { ...DEFAULT_ALGO_OPTS },
    }),
    setPanel: (panel) => {
      if (panel !== null && !(panel in PANEL_TITLES)) throw new Error(`invalid_panel: ${panel}`);
      p().theme.setPanel(panel as Panel);
      return { panel };
    },
    setStatus: (message) => {
      const text = String(message ?? "").slice(0, 500);
      p().scene.setMsg(text);
      return { message: text };
    },
    getSchema: () => {
      const d = p(), v = d.scene.v, caps = d.store.schemaCaps;
      return {
        types: v?.types ?? [],
        props: v?.props ?? [],
        edges: v?.edges ?? [],
        fields: v?.fields ?? {},
        caps: { scalarTypes: caps.scalarTypes, hiddenTypes: caps.hiddenTypes, edgeType: caps.edgeType, typeNoun: caps.typeNoun, propNoun: caps.propNoun },
      };
    },
    getNode: async (id) => {
      const d = p();
      const node = d.scene.nodes.find((n) => n.id === id);
      const insp = !d.store.isTempId(id) ? await d.store.inspect(id).catch(() => null) : null;
      const base = node ?? insp?.node;
      if (!base) throw new Error(`unknown_node: ${id}`);
      const i = d.derived.lite.ids.indexOf(id);
      const neighbors = i >= 0 ? d.derived.lite.und[i].map(([j]) => d.derived.lite.ids[j]) : [];
      return {
        id, label: d.derived.label(id), caption: d.derived.caption(base),
        cat: base.cat, ...(base.labels ? { labels: base.labels } : {}),
        props: insp?.node.props ?? base.props ?? {},
        degree: neighbors.length, neighbors, visible: d.scene.ids.includes(id),
        groups: (insp?.groups ?? []).map((g) => ({ pred: g.pred, label: g.label, back: g.back, count: g.nodes.length })),
      };
    },
    getPositions: (ids) => p().scene.graph.current?.getPositions(ids ?? p().scene.ids) ?? {},
    moveNode: (input) => {
      const d = p();
      if (!d.scene.ids.includes(input.id)) return { ok: false, error: `unknown_node: ${input.id}` };
      if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) return { ok: false, error: "invalid_position" };
      d.scene.graph.current?.moveNode(input.id, input.x, input.y);
      return { ok: true };
    },
    zoom: (factor) => {
      const g = p().scene.graph.current;
      if (!g) return 1;
      const next = Math.max(0.05, Math.min(8, g.getView().k * (Number.isFinite(factor) ? factor : 1)));
      g.setZoom(next);
      return next;
    },
    pan: (input) => p().scene.graph.current?.panBy(input.dx, input.dy),
    getHistory: () => {
      const d = p();
      return { canUndo: d.scene.past.length > 0, canRedo: d.scene.future.length > 0, past: d.scene.past.length, future: d.scene.future.length };
    },
    openInspector: async (id) => { await p().scene.openInspector(id); return { opened: id }; },
    openEdge: (input) => p().scene.openEdgePanel({ source: input.source, target: input.target, pred: input.pred }),
    closeInspector: () => p().scene.closeInspector(),

    // ---- analysis ----
    applyLayout: (layout) => {
      if (!LAYOUT_IDS.has(layout)) throw new Error(`invalid_layout: ${layout}`);
      const d = p();
      d.ui.setLayout(layout as LayoutKind);
      d.scene.graph.current?.applyLayout(layout as LayoutKind);
    },
    runAlgorithm: async (input) => {
      const d = p();
      const kind = input?.kind;
      if (!kind || !ALGO_IDS.has(kind)) throw new Error(`invalid_algorithm: ${kind ?? "(missing)"}`);
      const raw = { ...(input.params ?? {}) } as Record<string, unknown>;
      const from = typeof raw.from === "string" ? raw.from : undefined;
      const to = typeof raw.to === "string" ? raw.to : undefined;
      delete raw.from; delete raw.to;
      await d.algo.runAlgoNow(kind as Algo, raw as Partial<AlgoOpts>, from || to ? { from, to } : undefined);
      await waitForAnalysis(ref, kind);
      return analysisOf(ref.current);
    },
    getAnalysis,
    setAnalysisEnds: async (input) => {
      const d = p();
      const from = input.from ?? d.algo.ends.from;
      const to = input.to ?? d.algo.ends.to;
      d.algo.setEnds({ from, to });
      if (input.run) {
        if (!from || !to) throw new Error("Both from and to are required to run a path");
        await d.algo.runPath(from, to);
        await waitForAnalysis(ref, "path");
      }
      await tick(0);
      return analysisOf(ref.current);
    },
    saveAnalysisGroups: () => {
      const d = p();
      const fresh = d.algo.saveAlgoGroups();
      if (fresh) d.groups.setGroups((gs) => [...gs, ...fresh]);
      return { saved: fresh?.length ?? 0 };
    },
    cancelAnalysis: () => p().algo.cancel(),
    clearAnalysis: () => p().algo.clearAlgo(),

    // ---- groups & style ----
    createGroup: (input) => {
      const g = p().groups.createGroup(input?.nodeIds, input?.name);
      if (!g) throw new Error("no_nodes: pass nodeIds or select nodes first");
    },
    collapseGroup: (id) => {
      const d = p(), g = d.groups.groups.find((x) => x.id === id);
      if (!g) throw new Error(`unknown_group: ${id}`);
      d.groups.collapseGroup(g);
    },
    expandGroup: (id) => {
      const d = p();
      if (!d.groups.groups.some((x) => x.id === id)) throw new Error(`unknown_group: ${id}`);
      d.groups.expandGroup(id);
    },
    getGroups: () => {
      const d = p();
      return {
        groups: d.groups.groups.map((g) => ({
          ...g, count: g.nodeIds.length,
          collapsed: !!d.groups.collapsed[g.id],
          visibility: d.groups.groupVis[g.id] ?? "shown",
        })),
        analysis: d.algo.algoGroups.map((g) => ({ ...g, count: g.nodeIds.length })),
        collapsedCount: Object.keys(d.groups.collapsed).length,
      };
    },
    updateGroup: (input) => {
      const d = p(), g = d.groups.groups.find((x) => x.id === input.id);
      if (!g) throw new Error(`unknown_group: ${input.id}`);
      const patch: Record<string, unknown> = {};
      if (typeof input.name === "string") patch.name = input.name;
      if (typeof input.color === "string") patch.color = input.color;
      if (typeof input.description === "string") patch.description = input.description;
      const updated = d.groups.updateGroup(input.id, patch as Partial<GroupInput>);
      if (input.visibility) d.groups.setGroupVisibility(input.id, input.visibility);
      return updated;
    },
    deleteGroup: (input) => {
      const d = p(), g = d.groups.groups.find((x) => x.id === input.id);
      if (!g) throw new Error(`unknown_group: ${input.id}`);
      if (input.confirm !== g.name) throw new Error(`confirmation_mismatch: pass confirm "${g.name}"`);
      d.groups.deleteGroup(g.id);
      return { deleted: g.name };
    },
    setStyle: (input) => {
      const d = p();
      if (!input?.type || !input.patch) return;
      if (input.kind === "rel") {
        const color = input.patch.color;
        if (typeof color !== "string") throw new Error("rel styles support only { color }");
        d.ui.setRelStyle((s) => ({ ...s, [input.type]: { ...s[input.type], color } }));
      } else {
        d.ui.setStyle((s) => ({ ...s, [input.type]: { ...s[input.type], ...(input.patch as object) } }));
      }
    },

    // ---- export ----
    exportPNG: () => p().scene.graph.current?.exportPNG() ?? Promise.resolve(null),
    exportSVG: () => p().scene.graph.current?.exportSVG() ?? "",

    // ---- perspectives ----
    listPerspectives,
    getPerspective: (name) => findPerspective(name),
    openPerspective: async (input) => {
      const d = p(), s = findPerspective(input.name);
      d.scenesApi.loadScene(s);
      d.scenesApi.setSceneName(s.name);
      d.setNotes(s.notes ?? "");
      await tick(180);
      return { opened: s.name, nodes: s.ids.length };
    },
    savePerspective: (name) => p().scenesApi.saveScene(name),
    setNotes: (notes) => {
      const text = String(notes ?? "").slice(0, 5000);
      p().setNotes(text);
      return { notes: text };
    },
    deletePerspective: (input) => {
      const d = p();
      findPerspective(input.name);
      if (input.confirm !== input.name) throw new Error(`confirmation_mismatch: pass confirm "${input.name}"`);
      const remaining = d.scenesApi.deleteScene(input.name);
      return { deleted: input.name, remaining };
    },
    exportPerspective: (name) => name ? findPerspective(name) : p().scenesApi.buildScene(),
    importPerspective: (input) => {
      const d = p();
      const s = input.scene as {
        ids?: unknown; name?: unknown; notes?: unknown; snapshot?: { nodes?: unknown[] }; selection?: string[];
        groups?: { nodeIds?: string[]; [k: string]: unknown }[]; pos?: Record<string, [number, number]>;
      } | null;
      if (!s || !Array.isArray(s.ids)) throw new Error("invalid_perspective: scene.ids[] is required");
      const name = typeof s.name === "string" && s.name.trim() ? s.name.trim() : "Imported perspective";
      if (s.snapshot?.nodes?.length && input.asDrafts !== false) {
        const r = d.drafts.importSceneAsDrafts(s as never, input.mode ?? "replace");
        if (!r.ok) throw new Error(`invalid_perspective: ${r.error}`);
        const mapped = {
          ...s,
          name,
          ids: r.ids,
          pos: r.pos,
          snapshot: undefined,
          selection: (s.selection ?? []).map((id) => r.map.get(id) ?? id),
          groups: (s.groups ?? []).map((g) => ({ ...g, nodeIds: (g.nodeIds ?? []).map((id) => r.map.get(id) ?? id) })),
        };
        d.scenesApi.loadScene(mapped as never);
        d.scenesApi.setSceneName(name);
        d.setNotes(typeof s.notes === "string" ? s.notes : "");
        return { loaded: name, nodes: r.ids.length, drafts: r.nodes, edges: r.edges };
      }
      d.scenesApi.loadScene({ ...(s as object), name } as never);
      d.scenesApi.setSceneName(name);
      d.setNotes(typeof s.notes === "string" ? s.notes : "");
      return { loaded: name, nodes: (s.ids as unknown[]).length };
    },

    // ---- draft-first data writes ----
    bulkCreate: async (input) => {
      // Bulk import defaults to the full scene cap (10k), not the smaller
      // search limit: agents importing a dataset expect all of it on canvas.
      const run = () => p().drafts.bulkCreate({ nodes: input.nodes, edges: input.edges, limit: input.limit ?? MAX_SCENE_NODES });
      let r = run();
      // create_project returns before the remounted Explorer has loaded the
      // new project's schema; a follow-up bulk_create in the same script would
      // otherwise fail with "Schema not loaded". Wait briefly for it.
      for (let i = 0; !r.ok && r.error === "Schema not loaded" && i < 40; i++) {
        await new Promise((res) => setTimeout(res, 120));
        r = run();
      }
      if (!r.ok) throw new Error(r.error ?? "bulk_create_failed");
      const d = p();
      if (input.sync) {
        // Pass the just-staged objects: the React draft state has not committed
        // yet, so a plain sync would see "Nothing to sync" (BUG_REPORT #6).
        const sync = await d.drafts.syncForAgent(!!input.applySchema, {
          nodes: r.newNodes,
          edges: r.newEdges,
          ids: r.ids,
        });
        const wrote = "nodes" in sync ? sync.nodes ?? 0 : 0;
        if (sync.ok && r.nodes > 0 && wrote === 0) {
          throw new Error("bulk_create staged nodes but sync wrote none");
        }
        return { ...r, sync };
      }
      return r;
    },
    createNode: (input) => {
      const d = p();
      if (!input?.type) return { ok: false, error: "type is required" };
      const view = d.scene.graph.current?.getView();
      const size = d.scene.graph.current?.viewportSize();
      const cx = view && size ? (size.w / 2 - view.x) / view.k : 0;
      const cy = view && size ? (size.h / 2 - view.y) / view.k : 0;
      const r = d.drafts.createDraftNode({ ...input, at: { x: input.x ?? cx, y: input.y ?? cy } });
      return r.ok ? { ok: true, id: r.node.id, label: String(r.node.props.name ?? "") } : { ok: false, error: r.error };
    },
    updateNode: (input) => {
      const d = p();
      const node = d.scene.nodes.find((n) => n.id === input.id);
      if (!node) return { ok: false, error: `unknown_node: ${input.id}` };
      for (const [key, val] of Object.entries(input.set ?? {})) d.drafts.setNodeProp(input.id, key, val, input.types?.[key]);
      for (const key of input.del ?? []) d.drafts.delNodeProp(input.id, key);
      return { ok: true, dirty: d.drafts.dirtyCount };
    },
    deleteNode: async (input) => {
      const d = p();
      const node = d.scene.nodes.find((n) => n.id === input.id);
      if (!node) throw new Error(`unknown_node: ${input.id}`);
      const label = d.derived.caption(node);
      const alt = d.derived.label(input.id);
      if (input.confirm !== label && input.confirm !== alt) {
        throw new Error(`confirmation_mismatch: pass confirm "${label}" (or label "${alt}")`);
      }
      return d.cmds.deleteNodeNow(input.id);
    },
    deleteNodes: async (ids) => p().cmds.deleteNodesNow(ids),
    createEdge: (input) => {
      const r = p().drafts.connectNodes(input.source, input.target, input.pred);
      if (!r.ok) throw new Error(r.error ?? "edge_failed");
      return { ok: true };
    },
    updateEdge: (input) => {
      const r = p().drafts.updateEdgeFacets(input.source, input.target, input.pred, input.set ?? {}, input.del ?? []);
      if (!r.ok) throw new Error(r.error ?? "edge_update_failed");
      return r;
    },
    deleteEdge: async (input) => {
      const d = p();
      if (input.confirm !== true) throw new Error("confirmation_required: pass confirm: true");
      const exists = d.scene.links.some((l) => l.source === input.source && l.target === input.target && l.pred === input.pred)
        || d.draftState.addedEdges.some((l) => l.source === input.source && l.target === input.target && l.pred === input.pred);
      if (!exists) throw new Error(`unknown_edge: ${input.source} -[${input.pred}]-> ${input.target}`);
      return d.cmds.deleteEdgeNow(input.source, input.target, input.pred);
    },
    deleteEdges: async (edges) => p().cmds.deleteEdgesNow(edges),
    syncDrafts: (input) => p().drafts.syncForAgent(!!input?.applySchema),
    getDrafts: () => {
      const d = p();
      return {
        addedNodes: d.draftState.addedNodes,
        addedEdges: d.draftState.addedEdges,
        nodeEdits: p().draftState.nodeEdits,
        edgeEdits: p().draftState.edgeEdits,
        dirtyCount: p().drafts.dirtyCount,
        schemaReview: p().drafts.schemaReview,
      };
    },
    discardDrafts: (input) => {
      if (input?.confirm !== true) throw new Error("confirmation_required: pass confirm: true");
      const d = p(), dirty = d.drafts.dirtyCount;
      d.drafts.discardDraftNow();
      return { discarded: true, dirty };
    },

    // ---- scene loading & display ----
    loadSample: async () => {
      const found = await p().scene.runSample();
      await tick(120);
      return { loaded: found.length };
    },
    runSearch: async (input) => {
      const d = p();
      const query = (input?.query ?? "").trim();
      if (!query) throw new Error("query is required");
      if (!d.scene.v) throw new Error("not_ready: schema is still loading");
      const patterns = parse(query, d.scene.v);
      if (!patterns.length) throw new Error(`invalid_query: ${query}`);
      const found = await d.scene.runPatterns(patterns);
      await tick(120);
      return { matched: found.length, total: ref.current.scene.ids.length };
    },
    addToScene: (ids) => {
      const d = p();
      const before = new Set(d.scene.ids);
      const next = [...new Set([...d.scene.ids, ...cleanIds(ids)])].slice(0, Math.min(d.scene.cfg.limit, MAX_SCENE_NODES));
      d.scene.commit(next);
      d.scene.graph.current?.fit();
      return { added: next.filter((id) => !before.has(id)).length, total: next.length };
    },
    removeFromScene: (ids) => {
      const d = p(), drop = new Set(ids);
      const next = d.scene.ids.filter((id) => !drop.has(id));
      d.scene.commit(next);
      return { removed: d.scene.ids.length - next.length, total: next.length };
    },
    keepOnly: (input) => {
      const d = p();
      const requested = cleanIds(input?.ids ?? [...d.scene.sel]);
      if (!requested.length) throw new Error("selection_required: pass ids or select nodes");
      const keep = new Set(requested);
      const next = d.scene.ids.filter((id) => keep.has(id));
      if (!next.length) throw new Error("not_on_scene: none of the requested nodes are on the canvas");
      const removed = d.scene.ids.length - next.length;
      d.scene.commit(next);
      d.scene.graph.current?.fit();
      return { kept: next.length, removed, total: next.length };
    },
    undo: () => { const d = p(); const had = d.scene.past.length > 0; d.scene.undo(); return had; },
    redo: () => { const d = p(); const had = d.scene.future.length > 0; d.scene.redo(); return had; },
  };
}

export function useCanvasMcpCommands(deps: CanvasMcpDeps): void {
  const ref = useRef(deps);
  ref.current = deps;
  useEffect(() => registerCanvasCommands(buildCommands(ref)), []);
}
