/**
 * Explorer: main interactive canvas application shell.
 * Composes hooks (theme/scene/ui/groups/derived/algorithms/scenes/drafts),
 * wires commands/shortcuts, and renders the full canvas + dock + dialogs UI.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasStateSnapshot } from "../canvasCommands";
import { useCanvasMcpCommands } from "./useCanvasMcpCommands";
import { CLOSE_REQUESTED_EVENT, EMPTY_PINNED, GROUP_PREFIX, MAX_SCENE_NODES, OPEN_FILE_EVENT, PANEL_TITLES, QUIT_APPROVED_EVENT, STORE_RELOAD_EVENT, ACTIONS, type Ctx, type Scene } from "./constants";
import { buildDockGroups, compactGroupMeta, footerStatus, toolHintFor } from "./dock-config";
import { edgeKeyOf, inferValueType, type GraphStore, type ProjectStore, type Storage } from "../store";
import { parse } from "../search/parse";
import { legendPillVisible } from "../lib/legend";
import { snapshotPropKeys } from "../lib/snapshot";
import SearchBar from "../components/SearchBar";
import { GraphCanvas, assignColorSlots, latLng, type EngineStats, type LayoutKind } from "@graph-craft/canvas";
import { Dock, PanelModal, Popover } from "../dock/Dock";
import { Icon } from "../icons";
import {
  AgentsPanel, AnalyzePanel, FocusPanel, GroupsPanel, HelpPanel, LayersPanel, LayoutPanel, ScenesPanel, SchemaPanel, SettingsPanel, TimePanel,
} from "../panels";
import { IconPickerDialog, LabelPickerDialog, type CategoryStyle } from "../panels/Pickers";
import { ExportSceneModal } from "../components/ExportSceneModal";
import { LegendCard } from "../components/LegendCard";
import { NodeCreator } from "../components/NodeCreator";
import { ConfirmDialog, type ConfirmOptions } from "../ui/ConfirmDialog";
import { SchemaSyncDialog } from "../components/SchemaSync";
import { DetailCard } from "../components/DetailCard";
import { ImportModal } from "../import/ImportModal";
import { ContextMenu } from "../components/ContextMenu";
import { EmptyScene, SyncPill, ToolChipBar } from "../components/SceneChrome";
import { useTheme } from "../hooks/useTheme";
import { useScene } from "../hooks/useScene";
import { useCanvasUi } from "../hooks/useCanvasUi";
import { useGroups } from "../hooks/useGroups";
import { useDerived } from "../hooks/useDerived";
import { useAlgorithms } from "../hooks/useAlgorithms";
import { useScenes } from "../hooks/useScenes";
import { useDraftState, useDrafts } from "../hooks/useDrafts";
import { useShortcuts } from "../hooks/useShortcuts";
import { useProjects } from "../hooks/useProjects";
import type { AuthApi } from "../auth/auth";
import type { McpTransport } from "../hooks/useMcpPoller";
import type { FileSystem } from "../files/files";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useExplorerCommands } from "./useExplorerCommands";

export function Explorer({ store, storage, projects, mcpTransport, fs, auth, onLogout }: { store: GraphStore; storage: Storage; projects: ProjectStore; mcpTransport?: McpTransport; fs?: FileSystem; auth?: AuthApi; onLogout?: () => void }) {
  const theme = useTheme(storage);
  const draftState = useDraftState(storage);
  const scene = useScene(store, storage, draftState);
  const ui = useCanvasUi(storage);
  const groups = useGroups({ graph: scene.graph, pos: scene.pos, sel: scene.sel, setPosVer: scene.setPosVer });
  const [pathRel, setPathRel] = useState<string[]>([]);
  const narrow = useMediaQuery("(max-width: 1150px)");
  // Stable-incremental color slots: newcomers are assigned (canvas first),
  // assigned slots never move; same reference back when nothing is new.
  useEffect(() => {
    ui.setColorSlots((prev) => {
      const n = assignColorSlots(scene.nodes.map((x) => x.cat), scene.v?.types ?? [], prev.n);
      const e = assignColorSlots(scene.links.map((x) => x.pred), (scene.v?.edges ?? []).map((x) => x.pred), prev.e);
      return n === prev.n && e === prev.e ? prev : { n, e };
    });
  }, [scene.nodes, scene.links, scene.v, ui.setColorSlots]);
  const [sceneNotes, setSceneNotes] = useState("");
  const derived = useDerived({
    v: scene.v, nodes: scene.nodes, links: scene.links,
    nodeEdits: draftState.nodeEdits, edgeEdits: draftState.edgeEdits, posVer: scene.posVer,
    style: ui.style, relStyle: ui.relStyle, hiddenTypes: ui.hiddenTypes, hiddenRel: ui.hiddenRel,
    groups: groups.groups, collapsed: groups.collapsed, groupVis: groups.groupVis,
    pathRel, theme: theme.theme, paletteOffset: ui.paletteOffset, colorSlots: ui.colorSlots,
  });
  const algo = useAlgorithms({
    lite: derived.lite, pathLite: derived.pathLite, pathEdges: derived.pathEdges,
    visible: derived.derived, label: derived.label, theme: theme.theme, selected: scene.selected,
    selectionIds: [...scene.sel].filter((id) => !id.startsWith(GROUP_PREFIX)),
    setPanel: theme.setPanel, pathRel, setPathRel,
  });
  const scenesApi = useScenes({
    graph: scene.graph, pos: scene.pos, ids: scene.ids, commit: scene.commit,
    setPast: scene.setPast, setFuture: scene.setFuture, setIds: scene.setIds,
    fit: scene.fit, setMsg: scene.setMsg, storage, fs,
    snapshotRef: scene.snapshotRef,
    getSnapshot: () => ({
      nodes: scene.nodes
        .filter((n) => scene.ids.includes(n.id))
        .map((n) => ({ id: n.id, cat: n.cat, labels: n.labels, props: { ...n.props } })),
      edges: scene.links
        .filter((e) => scene.ids.includes(e.source) && scene.ids.includes(e.target))
        .map((e) => ({ source: e.source, target: e.target, pred: e.pred, facets: e.facets ? { ...e.facets } : undefined })),
    }),
    getViewState: () => ({
      layout: ui.layout, basemap: ui.basemap, hops: ui.hops, hideOthers: ui.hideOthers,
      hiddenTypes: ui.hiddenTypes, hiddenRel: ui.hiddenRel,
      style: ui.style as unknown as Record<string, unknown>, relStyle: ui.relStyle,
      groups: groups.groups as unknown as unknown[], collapsed: groups.collapsed, groupVis: groups.groupVis as unknown as Record<string, string>,
      view: scene.graph.current?.getView(),
      selection: scene.graph.current?.getSelection(),
      time: derived.time,
      pathRel,
      notes: sceneNotes,
      analysis: algo.lastAnalysis ?? undefined,
    }),
    applyViewState: (s) => {
      if (s.layout) ui.setLayout(s.layout as any);
      if (typeof s.basemap === "boolean") ui.setBasemap(s.basemap);
      if (typeof s.hops === "number") ui.setHops(s.hops);
      if (typeof s.hideOthers === "boolean") ui.setHideOthers(s.hideOthers);
      if (Array.isArray(s.hiddenTypes)) ui.setHiddenTypes(s.hiddenTypes);
      if (Array.isArray(s.hiddenRel)) ui.setHiddenRel(s.hiddenRel);
      if (s.style && typeof s.style === "object") ui.setStyle(s.style as any);
      if (s.relStyle && typeof s.relStyle === "object") ui.setRelStyle(s.relStyle as any);
      if (Array.isArray(s.groups)) groups.setGroups(s.groups as any);
      if (s.collapsed && typeof s.collapsed === "object") groups.setCollapsed(s.collapsed as any);
      if (s.groupVis && typeof s.groupVis === "object") groups.setGroupVis(s.groupVis as any);
      if (s.time && typeof s.time === "object") derived.setTime(s.time as any);
      if (Array.isArray(s.pathRel)) setPathRel(() => s.pathRel as string[]);
      if (typeof (s as any).notes === "string") setSceneNotes((s as any).notes);
      if (Array.isArray(s.selection)) scene.setSel(new Set(s.selection));
      if (s.analysis && typeof s.analysis === "object") {
        algo.setLastAnalysis(s.analysis as any);
        if (s.analysis.kind) algo.setAlgo(s.analysis.kind as any);
        const p = (s.analysis.params || {}) as any;
        if (typeof p.directed === "boolean" || typeof p.weightProp === "string" || typeof p.maxDepth === "number" || typeof p.pathMaxHops === "number" || typeof p.avoidSelection === "boolean" || typeof p.damping === "number" || typeof p.resolution === "number" || typeof p.normBetw === "boolean" || typeof p.wassermanFaust === "boolean" || typeof p.eigIters === "number" || typeof p.normHits === "boolean" || typeof p.degMode === "string") {
          algo.patchOpts(p);
        }
        if (p.pathMode) algo.setPathMode(p.pathMode);
        if (typeof p.pathK === "number") algo.setPathK(p.pathK);
        if (p.ends && typeof p.ends === "object") algo.setEnds(p.ends);
        // if snapshot result exists, the one-shot replay below applies it; otherwise rerun
        pendingAnalysisRerun.current = !(s.analysis as any).result;
        pendingAnalysisReplay.current = !!(s.analysis as any).result;
      } else {
        pendingAnalysisRerun.current = false;
        pendingAnalysisReplay.current = false;
        algo.clearAlgo();
      }
    },
  });

  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [modal, setModal] = useState<null | "schema" | "analyze">(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [relPrompt, setRelPrompt] = useState<{ source: string; target: string; x: number; y: number } | null>(null);
  const [relName, setRelName] = useState("");
  const [relErr, setRelErr] = useState("");
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  const askConfirm = (o: ConfirmOptions) => setConfirm(o);
  const closeVerdict = useRef<((v: boolean) => void) | null>(null);
  const closeConfirm = () => {
    setConfirm(null);
    if (closeVerdict.current) {
      closeVerdict.current(false);
      closeVerdict.current = null;
    }
  };
  const drafts = useDrafts(store, draftState, {
    v: scene.v, setV: scene.setV, ids: scene.ids, setIds: scene.setIds,
    nodes: scene.nodes, setNodes: scene.setNodes, links: scene.links, setLinks: scene.setLinks,
    commit: scene.commit, setSel: scene.setSel, setSelected: scene.setSelected,
    setGroups: groups.setGroups, setEnds: algo.setEnds, setInsp: scene.setInsp, clearAlgo: algo.clearAlgo,
    setPast: scene.setPast, setFuture: scene.setFuture,
    sceneList: scenesApi.sceneList, saveScenes: scenesApi.saveScenes, setSceneList: scenesApi.setSceneList,
    setMsg: scene.setMsg, edgeSel: scene.edgeSel, askConfirm, pos: scene.pos,
  });

  /** Scene files with embedded snapshot data become drafts, so Sync writes
   *  the imported nodes/edges into the project database. Files without a
   *  snapshot keep the old view-only import path. */
  const importSceneFile = async (file: File, mode: "replace" | "merge" = "replace") => {
    try {
      const text = await file.text();
      const s = JSON.parse(text) as Scene;
      if (!s || !Array.isArray(s.ids)) { scene.setMsg("Import failed: invalid scene file"); return; }
      if (s.snapshot?.nodes?.length) {
        const r = drafts.importSceneAsDrafts(s, mode);
        if (!r.ok) { scene.setMsg(`Import failed: ${r.error}`); return; }
        const mapped: Scene = {
          ...s,
          ids: r.ids,
          pos: r.pos,
          snapshot: undefined,
          selection: (s.selection ?? []).map((id) => r.map.get(id) ?? id),
          groups: ((s.groups ?? []) as { nodeIds?: string[]; [k: string]: unknown }[]).map((g) => ({ ...g, nodeIds: (g.nodeIds ?? []).map((id) => r.map.get(id) ?? id) })),
        };
        scenesApi.loadScene(mapped);
        scenesApi.setSceneName(s.name || file.name.replace(/\.graphcraftrelate$|\.perspective\.json$|\.json$/i, ""));
        if (typeof s.notes === "string") setSceneNotes(s.notes);
        return;
      }
      await scenesApi.importPerspective(file, mode);
    } catch (e) {
      scene.setMsg(e instanceof Error ? `Import failed: ${e.message}` : "Import failed");
    }
  };

  /** Open the relationship naming prompt at the midpoint of the two nodes
   *  instead of parking it at the bottom of the canvas. */
  const openRelPrompt = useCallback((source: string, target: string) => {
    const pos = scene.graph.current?.getPositions([source, target]) ?? {};
    const a = pos[source], b = pos[target], view = scene.graph.current?.getView();
    let x = 160, y = 160;
    if (a && b && view) {
      x = ((a.x + b.x) / 2) * view.k + view.x;
      y = ((a.y + b.y) / 2) * view.k + view.y;
    }
    setRelPrompt({ source, target, x, y });
    setRelName(drafts.newRel);
    setRelErr("");
  }, [scene, drafts.newRel]);

  const submitRel = useCallback(() => {
    if (!relPrompt) return;
    const pred = relName.trim();
    if (!pred) { setRelErr("Name the relationship"); return; }
    const r = drafts.connectNodes(relPrompt.source, relPrompt.target, pred);
    if (!r.ok) { setRelErr(r.error ?? "Could not add relationship"); return; }
    setRelPrompt(null); setRelName(""); setRelErr("");
  }, [relPrompt, relName, drafts]);

  const [stylePick, setStylePick] = useState<{ kind: "icon" | "labels"; type: string } | null>(null);
  const [seed, setSeed] = useState({ q: "", n: 0 });
  const [ep, setEp] = useState(store.getTarget());
  const [connStatus, setConnStatus] = useState<string[]>([]);
  useEffect(() => {
    if (!store.connectionStatus) return;
    const tick = () => { try { setConnStatus(store.connectionStatus!()); } catch { /* ignore */ } };
    tick();
    const t = setInterval(tick, 2000);
    return () => clearInterval(t);
  }, [store]);
  const [stats, setStats] = useState<EngineStats | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const importer = useMemo(() => store.createImporter(), [store]);
  const projectsApi = useProjects(projects);
  // Live canvas fields for the app-level session snapshot (App owns the poller).
  const canvasStateRef = useRef<() => CanvasStateSnapshot | null>(() => null);
  canvasStateRef.current = () => ({
    selection: scene.graph.current?.getSelection() ?? [],
    view: scene.graph.current?.getView() ?? null,
    dirty: drafts.dirtyCount,
    sceneNodes: derived.derived.nodes.length,
    sceneEdges: derived.derived.edges.length,
    analysis: {
      kind: algo.algo,
      running: algo.running,
      info: algo.algoInfo,
      resultKind: algo.resultKind,
      hasResult: !!algo.overlay || !!algo.lastAnalysis,
      groupCount: algo.algoGroups.length,
    },
    perspectives: scenesApi.sceneList.length,
    groups: groups.groups.length,
    layout: ui.layout,
    hiddenTypes: ui.hiddenTypes,
    hiddenRel: ui.hiddenRel,
    theme: theme.theme,
  });
  useEffect(() => {
    if (typeof window !== "undefined") window.__graphCraftCanvasState = (...a) => canvasStateRef.current(...a);
    return () => {
      if (typeof window !== "undefined") delete window.__graphCraftCanvasState;
    };
  }, []);
  const importFileRef = useRef<(file: File) => void>(() => {});
  importFileRef.current = (file: File) => void importSceneFile(file);
  useEffect(() => {
    const onFile = (e: Event) => {
      const d = (e as CustomEvent).detail as { name?: string; text?: string } | undefined;
      if (d?.text) importFileRef.current(new File([d.text], d.name || "scene.graphcraftrelate", { type: "application/json" }));
    };
    window.addEventListener(OPEN_FILE_EVENT, onFile);
    return () => window.removeEventListener(OPEN_FILE_EVENT, onFile);
  }, []);
  const pendingAnalysisRerun = useRef(false);
  const pendingAnalysisReplay = useRef(false);

  const { v, ids, nodes, links, sel } = scene;
  const allGroups = useMemo(() => [...derived.bubbledGroups, ...algo.algoGroups], [derived.bubbledGroups, algo.algoGroups]);

  const cmds = useExplorerCommands({
    store, scene, derived, draftState, groups, algo, drafts, scenesApi,
    sel, ids, nodes, links, v, setCtx, askConfirm, setImportOpen,
  });

  useShortcuts({
    setCtx, setInsp: scene.setInsp, setTool: ui.setTool, setPanel: theme.setPanel,
    openSearch: scene.openSearch, fit: scene.fit, zoom: scene.zoom,
    actRef: cmds.actRef, syncRef: cmds.syncRef,
    cycleTheme: theme.cycleTheme, cycleAccent: theme.cycleAccent,
  });

  // Deep links: ?search=...&run=true, ?ids=..., ?scene=Name
  useEffect(() => {
    if (!v) return;
    const u = new URLSearchParams(location.search), s = u.get("search"), i = u.get("ids"), sc = u.get("scene");
    if (i) scene.commit(i.split(",").filter(Boolean).slice(0, Math.min(scene.cfg.limit, MAX_SCENE_NODES)));
    if (sc) { const x = scenesApi.sceneList.find((z) => z.name === sc); if (x) scenesApi.loadScene(x); }
    if (s) { setSeed({ q: s, n: 1 }); if (u.get("run") === "true") { const ps = parse(s, v); scene.runPatterns(ps.length ? [ps[0]] : [{ slots: [{ filters: [{ text: s }] }], hops: [] }]); } else scene.openSearch(); }
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const load = () => {
      store.loadSchema()
        .then((x) => { scene.setV(x); scene.setMsg(`Connected · ${x.types.length} categories`); })
        .catch((e) => scene.setMsg(`Cannot reach ${store.displayName}: ` + e.message));
    };
    load();
    // Same-project reopen (or a sidecar reconnect) retries the connection.
    window.addEventListener(STORE_RELOAD_EVENT, load);
    return () => window.removeEventListener(STORE_RELOAD_EVENT, load);
  }, [store]); // eslint-disable-line react-hooks/exhaustive-deps

  // Expose the full canvas command surface for MCP/agent integrations.
  useCanvasMcpCommands({
    store, scene, derived, ui, groups, algo, drafts, draftState, scenesApi, cmds, theme,
    pathRel, notes: sceneNotes, setNotes: setSceneNotes,
  });

  // Unsaved-changes guards: desktop asks sync/discard/keep via the close bridge,
  // browsers rely on the generic tab-close prompt.
  const dirtyRef = useRef(0);
  dirtyRef.current = drafts.dirtyCount;
  const closeActs = useRef({ syncThen: drafts.syncThen, discardNow: drafts.discardDraftNow, ask: askConfirm });
  closeActs.current = { syncThen: drafts.syncThen, discardNow: drafts.discardDraftNow, ask: askConfirm };
  useEffect(() => {
    const desktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    const onCloseRequested = (e: Event) => {
      const detail = (e as CustomEvent).detail as { handled: boolean; resolve: (v: boolean) => void };
      const dirty = dirtyRef.current > 0;
      // Only a dirty board needs the sync/discard flow. With no drafts the
      // shell can close directly; leaving handled=true would make it wait
      // forever for a QUIT_APPROVED event that never comes.
      detail.handled = dirty;
      if (!dirty) {
        detail.resolve(true);
        return;
      }
      const n = dirtyRef.current;
      const acts = closeActs.current;
      const approveQuit = () => window.dispatchEvent(new Event(QUIT_APPROVED_EVENT));
      const settle = (v: boolean) => {
        if (closeVerdict.current) {
          closeVerdict.current(v);
          closeVerdict.current = null;
        }
      };
      closeVerdict.current = detail.resolve;
      acts.ask({
        title: "Unsaved changes",
        message: `Sync ${n} change${n === 1 ? "" : "s"} to the database before quitting?`,
        confirmLabel: "Sync + quit",
        cancelLabel: "Keep editing",
        altLabel: "Discard + quit",
        onConfirm: () => { settle(true); acts.syncThen(approveQuit); },
        onAlt: () => { settle(true); acts.discardNow(); approveQuit(); },
      });
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current > 0) e.preventDefault();
    };
    window.addEventListener(CLOSE_REQUESTED_EVENT, onCloseRequested);
    if (!desktop) window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener(CLOSE_REQUESTED_EVENT, onCloseRequested);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  // Apply saved analysis snapshot (static replay) or auto-rerun after a perspective loads.
  // One-shot: without the gate, every later data change would resurrect a cleared analysis.
  useEffect(() => {
    const a = algo.lastAnalysis as any;
    if (!a?.kind) return;
    if (a.result) {
      if (!pendingAnalysisReplay.current) return;
      pendingAnalysisReplay.current = false;
      algo.applyResultSnapshot(a.result, a.kind);
      pendingAnalysisRerun.current = false;
      return;
    }
    if (!pendingAnalysisRerun.current) return;
    if (!ids.length || derived.derived.nodes.length === 0) return;
    // wait a tick for layout/view/state to settle
    const t = setTimeout(() => {
      if (!pendingAnalysisRerun.current) return;
      pendingAnalysisRerun.current = false;
      if (a.kind === "path" && !(algo.ends.from && algo.ends.to)) return; // ends not restorable/visible
      algo.runAlgo();
    }, 120);
    return () => clearTimeout(t);
  }, [ids, derived.derived.nodes.length, algo.lastAnalysis, algo.ends.from, algo.ends.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = (v?.types ?? [])
    .map((t) => ({ t, n: nodes.filter((n) => n.cat === t).length }))
    .filter((c) => legendPillVisible(c.n, ui.hiddenTypes.includes(c.t)));
  const geoCount = useMemo(() => derived.nodeInputs.filter((n) => latLng(n.properties)).length, [derived.nodeInputs]);
  const selNodes = useMemo(() => [...sel].filter((id) => !id.startsWith(GROUP_PREFIX)), [sel]);
  const two = selNodes.length === 2;

  const restyleAll = useCallback(() => {
    ui.setPaletteOffset((o) => o + 1);
    ui.setStyle((s) => {
      const out: Record<string, CategoryStyle> = {};
      for (const [t, st] of Object.entries(s)) {
        const { color: _dropped, ...keep } = st;
        if (keep.icon || keep.caption || keep.imageProp) out[t] = keep;
      }
      return out;
    });
    ui.setRelStyle({});
    scene.setMsg("Restyled every type with a fresh palette");
  }, [ui, scene]);
  const dockGroups = buildDockGroups({
    tool: ui.tool, setTool: ui.setTool, panel: theme.panel, setPanel: theme.setPanel,
    layout: ui.layout, overlay: algo.overlay, timeOn: derived.time.on, groupCount: groups.groups.length,
    themeChoice: theme.themeChoice, nextTheme: theme.nextTheme, cycleTheme: theme.cycleTheme,
    omarchyAvailable: theme.omarchyAvailable, followOmarchy: theme.followOmarchy, setFollowOmarchy: theme.setFollowOmarchy,
    accent: theme.accent, nextAccent: theme.nextAccent, cycleAccent: theme.cycleAccent,
    canUndo: !!scene.past.length, canRedo: !!scene.future.length, undo: scene.undo, redo: scene.redo,
    fit: scene.fit, zoom: scene.zoom, act: cmds.act, restyle: restyleAll,
  });
  const toolHint = toolHintFor(ui.tool);
  const styleOf = useCallback((t: string): CategoryStyle => ui.style[t] ?? {}, [ui.style]);
  const toggleType = (t: string) => {
    if (ui.hiddenTypes.includes(t)) { ui.setHiddenTypes((h) => h.filter((x) => x !== t)); return; }
    if (nodes.some((x) => x.cat === t)) ui.setHiddenTypes((h) => [...h, t]);
  };
  const toggleRel = (pred: string) => {
    if (ui.hiddenRel.includes(pred)) { ui.setHiddenRel((h) => h.filter((x) => x !== pred)); return; }
    if ((derived.counts.rt[pred] ?? 0) > 0) ui.setHiddenRel((h) => [...h, pred]);
  };
  const loadType = (t: string) => {
    scene.runPatterns([{ slots: [{ type: t, filters: [] }], hops: [] }]);
  };
  const loadRel = (pred: string) => {
    const g = derived.relSchema.find((r) => r.pred === pred);
    if (g) scene.runPatterns(g.edges.map((e) => ({ slots: [{ type: e.src, filters: [] }, { type: e.dst, filters: [] }], hops: [{ pred, dir: "out" }] })));
  };
  const analyzePanel = (
    <AnalyzePanel
      algo={algo.algo} setAlgo={algo.setAlgo} mode={algo.pathMode} setMode={algo.setPathMode} k={algo.pathK} setK={algo.setPathK}
      opts={algo.algoOpts} setOpts={algo.patchOpts} weightOptions={derived.weightOptions}
      relTypes={derived.relTypeNames} pathRel={pathRel}
      togglePathRel={(t) => setPathRel((cur) => { const all = cur.length === 0 ? derived.relTypeNames : cur; const next = all.includes(t) ? all.filter((x) => x !== t) : [...all, t]; return next.length === derived.relTypeNames.length ? [] : next; })}
      ends={algo.ends} label={derived.label} swap={() => { const n = { from: algo.ends.to, to: algo.ends.from }; algo.setEnds(n); if (n.from && n.to) void algo.runPath(n.from, n.to); }}
      run={algo.runAlgo} clear={() => { algo.clearAlgo(); algo.setEnds({}); }} cancel={algo.cancel} running={algo.running} progress={algo.progress}
      info={algo.algoInfo} heat={algo.legendHeat}
      canRun={derived.derived.nodes.length > 0} hasResult={!!algo.overlay || !!algo.ends.from || !!algo.ends.to}
      saveGroups={algo.algoGroups.length && algo.resultKind ? `Save ${algo.algoGroups.length} ${algo.resultKind}${algo.algoGroups.length === 1 ? "" : "s"} as group${algo.algoGroups.length === 1 ? "" : "s"}` : null} onSaveGroups={cmds.saveAlgoGroups}
      resultGroups={algo.algoGroups} onSaveGroup={cmds.saveAlgoGroupAt}
      hasGeo={geoCount > 1} nodeTypes={v?.types ?? []} selectedLabel={scene.selected ? derived.label(scene.selected.id) : null}
      canAvoidSelection={selNodes.length > 0}
      explain={[
        `Scope: ${derived.derived.nodes.length} nodes, ${derived.derived.edges.length} edges (visible graph).`,
        algo.algo === "path" ? `Mode: ${algo.pathMode}${algo.pathMode === "shortest" && algo.algoOpts.weightMode === "distance" ? `, weighted by distance` : algo.algoOpts.weightProp && algo.pathMode === "shortest" ? `, weighted by ${algo.algoOpts.weightProp}` : ""}${algo.algoOpts.pathMaxHops ? `, max hops ${algo.algoOpts.pathMaxHops}` : ""}${algo.algoOpts.avoidSelection ? ", avoiding selected nodes" : ""}${pathRel.length ? `, rel filter on` : ""}.` : `Algorithm: ${algo.algo}${algo.algoOpts.directed ? ", directed" : ", undirected"}${algo.algoOpts.weightProp ? `, weight=${algo.algoOpts.weightProp}` : ""}.`,
        "Worker-backed when supported (cancellable), including constrained and weighted shortest paths; some algorithms may fall back to main thread. Sync third-party computations report start/end but not mid-execution percent progress.",
        "Limitations: results depend on currently visible/loaded data and filters; k/all path enumeration for weighted multi-path cases is not fully equivalent to constrained unweighted modes."
      ]}
    />
  );

  return (
    <div className="app" onClick={() => ctx && setCtx(null)} onContextMenu={(e) => e.preventDefault()}>
      <main className={`scene${scene.insp || scene.edgeSel ? " inspecting" : ""}`} ref={scene.sceneRef} onPointerDown={(e) => { drafts.clickPos.current = { x: e.clientX, y: e.clientY }; }}>
        <GraphCanvas
          ref={scene.graph}
          nodes={derived.derived.nodes}
          edges={derived.derived.edges}
          theme={theme.theme}
          mode="auto"
          tool={ui.tool}
          selectShape={ui.shape}
          hops={ui.hops}
          hideOthers={ui.hideOthers}
          pinned={EMPTY_PINNED}
          groups={allGroups}
          overlay={algo.overlay}
          typeStyles={derived.typeStyles}
          nodeStyles={algo.nodeStyles}
          edgeTypeStyles={ui.relStyle}
          paletteOffset={ui.paletteOffset}
          autoNodeColors={derived.autoNode}
          autoEdgeColors={derived.autoEdge}
          basemap={ui.basemap}
          panelOpen={!!scene.insp}
          onSelect={scene.setSelected}
          onSelection={(s) => scene.setSel(new Set(s))}
          onAddNode={drafts.addNode}
          onConnect={openRelPrompt}
          onOpenDetails={(kind, id) => {
            if (kind === "node") scene.openInspector(id, drafts.clickPos.current);
            else { const e = derived.edgeById.get(id); if (e) scene.openEdgePanel({ source: e.source, target: e.target, pred: e.label ?? "" }, drafts.clickPos.current); }
          }}
          onCtrlSelect={algo.ctrlPick}
          onContextMenu={(info) => cmds.openCtxAt(info.x, info.y, info.node?.id ?? undefined, info.edgeId)}
          onSelectEdge={(id) => {
            if (!id) return scene.setEdgeSel(null);
            const e = derived.edgeById.get(id);
            if (e) scene.openEdgePanel({ source: e.source, target: e.target, pred: e.label ?? "" }, drafts.clickPos.current);
            else scene.setEdgeSel(null);
          }}
          onStats={setStats}
        />
        {v && <SearchBar v={v} color={derived.color} actions={[...ACTIONS, store.syncLabel]} seed={seed} onPatterns={scene.runPatterns} onSample={scene.runSample} onAction={cmds.act} onError={scene.setMsg} />}
        {v && nodes.length > 0 && <LegendCard
          types={cats.map(({ t, n }) => ({ t, n, color: derived.color(t), hidden: ui.hiddenTypes.includes(t), icon: ui.style[t]?.icon ?? "" }))}
          rels={derived.relSchema.filter((r) => legendPillVisible(r.n, ui.hiddenRel.includes(r.pred))).map((r) => ({ ...r, hidden: ui.hiddenRel.includes(r.pred) }))}
          onPickType={toggleType}
          onSelectType={(t) => {
            ui.setHiddenTypes((h) => h.filter((x) => x !== t));
            scene.setSel(new Set(nodes.filter((x) => x.cat === t).map((x) => x.id)));
          }}
          onPickRel={toggleRel}
          onTypeColor={(t, c) => ui.setStyle((s) => ({ ...s, [t]: { ...s[t], color: c } }))}
          onRelColor={(pred, c) => ui.setRelStyle((s) => ({ ...s, [pred]: { color: c } }))}
          onStyleIcon={(t) => setStylePick({ kind: "icon", type: t })}
          onStyleLabels={(t) => setStylePick({ kind: "labels", type: t })}
        />}
        {stylePick?.kind === "icon" && (
          <IconPickerDialog
            value={styleOf(stylePick.type)?.icon ?? ""}
            onPick={(name) => ui.setStyle((s) => ({ ...s, [stylePick.type]: { ...s[stylePick.type], icon: name || undefined } }))}
            onClose={() => setStylePick(null)}
          />
        )}
        {stylePick?.kind === "labels" && v && (() => {
          const t = stylePick.type;
          const map = derived.fieldSamples(t);
          const hidden = new Set(store.schemaCaps.hiddenTypes);
          const options = (v.fields[t] ?? []).filter((f) => !hidden.has(v.props.find((x) => x.name === f)?.type ?? "")).map((name) => {
            const s = map.get(name);
            const sample = s?.sample ?? "";
            return {
              name, sample, count: s?.count ?? 0,
              thumb: /^(https?:|data:|blob:|\/)/.test(sample.trim()) ? sample.trim() : undefined,
              type: v.props.find((x) => x.name === name)?.type ?? inferValueType([s?.raw]),
            };
          });
          return (
            <LabelPickerDialog
              typeName={t}
              options={options}
              caption={styleOf(t)?.caption ?? ""}
              imageProp={styleOf(t)?.imageProp ?? ""}
              onPatch={(patch) => ui.setStyle((s) => ({ ...s, [t]: { ...s[t], ...patch } }))}
              onClose={() => setStylePick(null)}
            />
          );
        })()}
        {!ids.length && v && <EmptyScene onSample={scene.runSample} onSearch={scene.openSearch} />}
        {(scene.insp || scene.edgeSel) && (
          <DetailCard
            insp={scene.insp} edgeSel={scene.edgeSel} at={scene.edgeSel ? scene.edgeAt : scene.inspAt}
            color={derived.color} caption={derived.caption} label={derived.label}
            effectiveProps={derived.effectiveProps} propTypeOf={derived.propTypeOf}
            nodeEdits={draftState.nodeEdits} curEdgeFacets={drafts.curEdgeFacets} scalarTypes={store.schemaCaps.scalarTypes}
            setNodeProp={drafts.setNodeProp} delNodeProp={drafts.delNodeProp}
            setEdgeFacet={drafts.setEdgeFacet} delEdgeFacet={drafts.delEdgeFacet}
            copyVal={scene.copyVal} setEdgeSel={scene.setEdgeSel} closeInspector={scene.closeInspector}
            show={scene.show} expand={scene.expand} setMsg={scene.setMsg}
          />
        )}
        {v && (
          <datalist id="bloom-rels">{[...new Set(v.props.filter((x) => x.type === store.schemaCaps.edgeType).map((x) => x.name))].map((t) => <option key={t} value={t} />)}</datalist>
        )}
        {drafts.pendingCreate && v && (
          <NodeCreator
            x={drafts.pendingCreate.x} y={drafts.pendingCreate.y} v={v} nodes={nodes} labelOf={derived.label}
            scalarTypes={store.schemaCaps.scalarTypes}
            onSave={drafts.saveCreated} onClose={() => drafts.setPendingCreate(null)}
          />
        )}
        {drafts.dirtyCount > 0 && (
          <SyncPill count={drafts.dirtyCount} syncLabel={store.syncLabel} onSync={() => void cmds.syncRef.current()} onDiscard={drafts.discardDraft} />
        )}
        <button
          className="project-pill" title="Open projects"
            onClick={() => { location.hash = "#/projects"; }}
          >
            <Icon name="folder" size={16} strokeWidth={1.8} />
            <span>{projectsApi.currentLabel || store.displayName}</span>
          </button>
        <div className="gc">
          <ToolChipBar tool={ui.tool} toolHint={toolHint} shape={ui.shape} setShape={ui.setShape} newRel={drafts.newRel} setNewRel={drafts.setNewRel} />
          <Dock
            groups={dockGroups}
            compact={narrow}
            groupMeta={compactGroupMeta({ tool: ui.tool, themeChoice: theme.themeChoice, omarchyAvailable: theme.omarchyAvailable, followOmarchy: theme.followOmarchy })}
            footer={<p className="dock-meta">{footerStatus({ msg: scene.msg, nodes: derived.derived.nodes.length, edges: derived.derived.edges.length, stats, selSize: sel.size })}</p>}
            panel={
              theme.panel && (
                <Popover
                title={PANEL_TITLES[theme.panel]} wide={theme.panel === "agents"} onClose={() => theme.setPanel(null)}
                actions={(theme.panel === "schema" || theme.panel === "analyze") && (
                  <button className="x" title="Open large view" aria-label="Open large view" onClick={() => setModal(theme.panel as "schema" | "analyze")}>
                    <Icon name="expand" size={16} strokeWidth={1.8} />
                  </button>
                )}
              >
                  {theme.panel === "layout" && <LayoutPanel layout={ui.layout} onLayout={(k: LayoutKind) => { ui.setLayout(k); scene.graph.current?.applyLayout(k); }} geoCount={geoCount} total={derived.nodeInputs.length} basemap={ui.basemap} setBasemap={ui.setBasemap} />}
                  {theme.panel === "focus" && <FocusPanel hops={ui.hops} setHops={ui.setHops} hide={ui.hideOthers} setHide={ui.setHideOthers} hasNode={!!scene.selected} selCount={sel.size} onNeighbours={cmds.selectNeighbours} onInvert={cmds.invertSel} onClear={() => scene.graph.current?.selectNode(null)} onKeep={() => cmds.act("Keep selected only")} onDelete={() => cmds.deleteNodes([...sel])} />}
                  {theme.panel === "analyze" && analyzePanel}
                  {theme.panel === "time" && <TimePanel keys={derived.timeKeys} time={derived.time} setTime={derived.setTime} playing={derived.playing} setPlaying={derived.setPlaying} />}
                  {theme.panel === "groups" && (
                    <GroupsPanel
                      groups={groups.groups} collapsed={groups.collapsed} selCount={sel.size} onCreate={() => groups.createGroup()}
                      vis={groups.groupVis}
                      onRename={(id, name) => groups.setGroups((gs) => gs.map((g) => (g.id === id ? { ...g, name } : g)))}
                      onRecolor={(id, c) => groups.setGroups((gs) => gs.map((g) => (g.id === id ? { ...g, color: c } : g)))}
                      onDescribe={(id, description) => groups.setGroups((gs) => gs.map((g) => (g.id === id ? { ...g, description } : g)))}
                      onCycleVis={groups.cycleGroupVis}
                      onDelete={(id) => { groups.setGroupVis((vis) => { const { [id]: _v, ...rest } = vis; return rest; }); groups.setGroups((gs) => gs.filter((g) => g.id !== id)); groups.setCollapsed((cc) => { const { [id]: _x, ...rest } = cc; return rest; }); }}
                      onSelect={(g) => cmds.selectIds(g.nodeIds)} onOnly={(g) => { const keep = new Set(g.nodeIds); const next = ids.filter((id) => keep.has(id)); if (!next.length) scene.setMsg("That group has no nodes on the canvas"); else scene.commit(next); }}
                      onToggle={(g) => (g.id in groups.collapsed ? groups.expandGroup(g.id) : groups.collapseGroup(g))}
                    />
                  )}
                  {theme.panel === "scenes" && (
                    <ScenesPanel
                      scenes={scenesApi.sceneList} sceneName={scenesApi.sceneName} setSceneName={scenesApi.setSceneName}
                      notes={sceneNotes} setNotes={setSceneNotes}
                      canSave={ids.length > 0} onSave={() => scenesApi.saveScene()} onCopyLink={scenesApi.link}
                      onLoad={(s) => { const full = scenesApi.sceneList.find((x) => x.name === s.name); if (full) scenesApi.loadScene(full); }}
                      onDelete={(s) => { const n = scenesApi.sceneList.filter((x) => x.name !== s.name); scenesApi.setSceneList(n); scenesApi.saveScenes(n); }}
                      canExport={derived.derived.nodes.length > 0} onPNG={scenesApi.exportPNG} onSVG={scenesApi.exportSVG}
                      onExportPerspective={() => setExportOpen(true)} onImportPerspective={importSceneFile}
                      onImport={importer ? () => setImportOpen(true) : undefined}
                    />
                  )}
                  {theme.panel === "settings" && (
                    <SettingsPanel
                      username={auth?.whoami()?.name} onLogout={onLogout}
                      endpoint={ep} setEndpoint={setEp} onSaveEndpoint={() => { store.setTarget(ep); location.reload(); }}
                      targetTitle={`${store.displayName} target`} targetHint={store.targetHint} statusLines={connStatus}
                      limit={scene.cfg.limit} setLimit={(limit) => scene.setCfg({ ...scene.cfg, limit })}
                      per={scene.cfg.per} setPer={(per) => scene.setCfg({ ...scene.cfg, per })}
                      themeChoice={theme.themeChoice} nextTheme={theme.nextTheme} cycleTheme={theme.cycleTheme}
                      accent={theme.accent} nextAccent={theme.nextAccent} cycleAccent={theme.cycleAccent}
                    />
                  )}
                  {theme.panel === "help" && <HelpPanel v={v} help={store.help} />}
                  {theme.panel === "schema" && v && <SchemaPanel schema={v} caps={store.schemaCaps} onAlter={cmds.applySchema} />}
                  {theme.panel === "agents" && (
                    <AgentsPanel
                      projectLabel={projectsApi.currentLabel}
                      selCount={sel.size}
                      sceneNodes={derived.derived.nodes.length}
                      sceneEdges={derived.derived.edges.length}
                      dirty={drafts.dirtyCount}
                      connected={!!mcpTransport}
                    />
                  )}
                  {theme.panel === "layers" && v && (
                    <LayersPanel
                      types={(v.types ?? []).map((t) => ({ t, n: nodes.filter((x) => x.cat === t).length, color: derived.color(t), hidden: ui.hiddenTypes.includes(t) }))}
                      rels={derived.relSchema.map((r) => ({ ...r, hidden: ui.hiddenRel.includes(r.pred) }))}
                      onLoadType={loadType} onToggleType={toggleType} onLoadRel={loadRel} onToggleRel={toggleRel}
                    />
                  )}
                </Popover>
              )
            }
          />
          {modal === "schema" && v && (
            <PanelModal title="Schema" onClose={() => setModal(null)}>
              <SchemaPanel schema={v} caps={store.schemaCaps} onAlter={cmds.applySchema} />
            </PanelModal>
          )}
          {modal === "analyze" && (
            <PanelModal title="Analyze" onClose={() => setModal(null)}>
              {analyzePanel}
            </PanelModal>
          )}
          {exportOpen && (
            <PanelModal title="Export scene" onClose={() => setExportOpen(false)}>
              <ExportSceneModal
                filename={scenesApi.sceneName.trim() || "scene"}
                nodeKeys={snapshotPropKeys(scene.nodes, scene.links).nodeKeys}
                edgeKeys={snapshotPropKeys(scene.nodes, scene.links).edgeKeys}
                onClose={() => setExportOpen(false)}
                onExport={(opts, name) => { scenesApi.exportPerspective(opts, name); setExportOpen(false); }}
              />
            </PanelModal>
          )}
        </div>
        {relPrompt && (() => {
          const w = scene.sceneRef.current?.clientWidth ?? 900;
          const h = scene.sceneRef.current?.clientHeight ?? 700;
          const left = Math.max(12, Math.min(relPrompt.x - 150, w - 312));
          const top = Math.max(12, Math.min(relPrompt.y - 72, h - 170));
          return (
            <div className="rel-prompt" style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
              <div className="rel-prompt-title">New relationship</div>
              <input
                autoFocus className="field" aria-label="Relationship type" placeholder="e.g. ACTED_IN"
                value={relName} onChange={(e) => { setRelName(e.target.value); setRelErr(""); }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") { e.preventDefault(); submitRel(); }
                  else if (e.key === "Escape") { e.preventDefault(); setRelPrompt(null); setRelErr(""); }
                }}
              />
              {relErr && <p className="hint">{relErr}</p>}
              <div className="row">
                <button className="btn primary" disabled={!relName.trim()} onClick={submitRel}>Connect</button>
                <button className="btn" onClick={() => { setRelPrompt(null); setRelErr(""); }}>Cancel</button>
              </div>
            </div>
          );
        })()}
        {ctx && (
          <ContextMenu
            ctx={ctx} selNodes={selNodes} two={two} ends={algo.ends} act={cmds.act} setCtx={setCtx}
            openInspector={scene.openInspector} openEdgePanel={scene.openEdgePanel} expand={scene.expand}
            setEnd={algo.setEnd} deleteNode={cmds.deleteNode} deleteEdge={cmds.deleteEdge}
            onHideRel={(pred) => ui.setHiddenRel((h) => (h.includes(pred) ? h : [...h, pred]))}
          />
        )}
        <ConfirmDialog dialog={confirm} onClose={closeConfirm} />
        {drafts.schemaReview && (
          <SchemaSyncDialog
            draft={drafts.schemaReview}
            caps={store.schemaCaps}
            onApply={drafts.applySchemaReview}
            onSkip={() => { drafts.setSchemaReview(null); void drafts.doSync(); }}
            onClose={() => { drafts.setSchemaReview(null); drafts.cancelAfterSync(); }}
          />
        )}
        {importOpen && importer && (
          <ImportModal
            importer={importer}
            scalarTypes={store.schemaCaps.scalarTypes}
            onClose={() => setImportOpen(false)}
            onDone={(imported, mode) => {
              setImportOpen(false);
              if (!imported.length) return;
              if (mode === "open") {
                scene.commit(imported.slice(0, Math.min(scene.cfg.limit, MAX_SCENE_NODES)));
                setTimeout(() => scene.fit(), 60);
              } else {
                scene.show(imported);
              }
              store.loadSchema().then(scene.setV).catch(() => {});
            }}
          />
        )}
      </main>
    </div>
  );
}
