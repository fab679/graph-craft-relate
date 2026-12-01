/**
 * Canvas command surface (foundation for MCP/agent control).
 * Exposes imperative operations over the live canvas/app state.
 * Commands are best-effort and no-op when prerequisites are missing.
 *
 * Transport convention (browser bridge and desktop poller alike): each
 * command takes at most ONE argument — the envelope's `args` value.
 * Multi-field commands take a single input object. Commands may be async;
 * transports await them.
 */
import type { Neo4jImportInput, Neo4jImportResult, ProjectRef } from "./store";

/** Live analysis state an agent needs to understand and replay a run. */
export interface AnalysisSnapshot {
  kind: string;
  running: boolean;
  progress: unknown;
  info: string;
  resultKind: string | null;
  params: Record<string, unknown>;
  ends: { from?: string; to?: string };
  overlay: unknown;
  groups: { id: string; name: string; description?: string; color?: string; nodeIds: string[] }[];
  nodeStyles: Record<string, unknown>;
  last: { kind: string; info?: string; at?: number; stats?: unknown; limitations?: string[]; hasResult: boolean } | null;
}

export interface PerspectiveSummary {
  name: string;
  ids: number;
  version?: number;
  hasView: boolean;
  hasAnalysis: boolean;
  hasGroups: boolean;
}

export interface SceneQuery {
  limit?: number;
  offset?: number;
  includeProps?: boolean;
  includePositions?: boolean;
}

export interface SceneSnapshot {
  nodes: { id: string; label: string; cat: string; labels?: string[]; degree?: number; props?: Record<string, unknown>; x?: number; y?: number }[];
  edges: { source: string; target: string; pred: string; facets?: Record<string, unknown> }[];
  totalNodes: number;
  totalEdges: number;
  truncated: boolean;
}

export interface CreateNodeInput {
  type: string;
  label?: string;
  props?: Record<string, unknown>;
  rels?: { pred: string; target: string; dir?: "in" | "out" }[];
  x?: number;
  y?: number;
}

export type CanvasCommands = {
  select: (ids: string[]) => void;
  getSelection: () => string[];
  getFocus: () => Promise<Record<string, unknown>>;
  addToSelection: (ids: string[]) => string[];
  removeFromSelection: (ids: string[]) => string[];
  selectAll: () => string[];
  focus: (id: string) => void;
  fit: (ids?: string[]) => void;
  setView: (v: { x: number; y: number; k: number }) => void;
  getView: () => { x: number; y: number; k: number } | null;
  getScene: (input?: SceneQuery) => SceneSnapshot;
  getViewport: () => { view: { x: number; y: number; k: number }; size: { w: number; h: number }; visible: string[] } | null;
  getViewState: () => Record<string, unknown>;
  setViewFilters: (input: Record<string, unknown>) => Record<string, unknown>;
  getSettings: () => Record<string, unknown>;
  setTheme: (theme: string) => Record<string, unknown>;
  setAccent: (accent: string) => Record<string, unknown>;
  setSearchLimits: (input: { limit: number; per: number }) => { limit: number; per: number };
  navigate: (route: string) => { board: string };
  getAlgorithmCatalog: () => { algorithms: { id: string; label: string; note: string }[]; defaults: Record<string, unknown> };
  setPanel: (panel: string | null) => { panel: string | null };
  setStatus: (message: string) => { message: string };
  getSchema: () => unknown;
  getNode: (id: string) => Promise<unknown>;
  getPositions: (ids?: string[]) => Record<string, { x: number; y: number }>;
  moveNode: (input: { id: string; x: number; y: number }) => { ok: boolean; error?: string };
  zoom: (factor: number) => number;
  pan: (input: { dx: number; dy: number }) => void;
  getHistory: () => { canUndo: boolean; canRedo: boolean; past: number; future: number };
  openInspector: (id: string) => Promise<unknown>;
  openEdge: (input: { source: string; target: string; pred: string }) => void;
  closeInspector: () => void;
  applyLayout: (layout: string) => void;
  runAlgorithm: (input: { kind: string; params?: Record<string, unknown> }) => Promise<AnalysisSnapshot>;
  getAnalysis: () => AnalysisSnapshot;
  setAnalysisEnds: (input: { from?: string; to?: string; run?: boolean }) => Promise<AnalysisSnapshot>;
  saveAnalysisGroups: () => { saved: number };
  cancelAnalysis: () => void;
  clearAnalysis: () => void;
  createGroup: (input: { nodeIds?: string[]; name?: string }) => void;
  collapseGroup: (id: string) => void;
  expandGroup: (id: string) => void;
  getGroups: () => Record<string, unknown>;
  updateGroup: (input: { id: string; name?: string; color?: string; description?: string; visibility?: "shown" | "bubbleOff" | "hidden" }) => unknown;
  deleteGroup: (input: { id: string; confirm: string }) => { deleted: string };
  setStyle: (input: { type: string; kind?: "node" | "rel"; patch: Record<string, unknown> }) => void;
  exportPNG: () => Promise<Blob | null>;
  exportSVG: () => string;
  listPerspectives: () => PerspectiveSummary[];
  getPerspective: (name: string) => unknown;
  openPerspective: (input: { name: string }) => Promise<{ opened: string; nodes: number }>;
  savePerspective: (name?: string) => { saved: string; nodes: number };
  setNotes: (notes: string) => { notes: string };
  deletePerspective: (input: { name: string; confirm: string }) => { deleted: string; remaining: number };
  exportPerspective: (name?: string) => unknown;
  importPerspective: (input: { scene: unknown; mode?: "replace" | "merge"; asDrafts?: boolean }) => { loaded: string; nodes: number; drafts?: number; edges?: number };
  createNode: (input: CreateNodeInput) => { ok: boolean; id?: string; label?: string; error?: string };
  bulkCreate: (input: { nodes: import("./hooks/useDrafts").BulkNodeInput[]; edges?: import("./hooks/useDrafts").BulkEdgeInput[]; sync?: boolean; applySchema?: boolean; limit?: number }) => Promise<unknown>;
  updateNode: (input: { id: string; set?: Record<string, unknown>; del?: string[]; types?: Record<string, string> }) => { ok: boolean; dirty?: number; error?: string };
  deleteNode: (input: { id: string; confirm: string }) => Promise<{ deleted: string }>;
  deleteNodes: (ids: string[]) => Promise<{ deleted: number; failed: { id: string; error: string }[] }>;
  deleteEdges: (edges: { source: string; target: string; pred: string }[]) => Promise<{ deleted: number; failed: { edge: string; error: string }[] }>;
  createEdge: (input: { source: string; target: string; pred: string }) => { ok: boolean; error?: string };
  updateEdge: (input: { source: string; target: string; pred: string; set?: Record<string, unknown>; del?: string[] }) => { ok: boolean; facets?: Record<string, unknown>; error?: string };
  deleteEdge: (input: { source: string; target: string; pred: string; confirm: boolean }) => Promise<{ deleted: string }>;
  syncDrafts: (input?: { applySchema?: boolean }) => Promise<Record<string, unknown>>;
  getDrafts: () => Record<string, unknown>;
  discardDrafts: (input?: { confirm?: boolean }) => { discarded: boolean; dirty: number };
  loadSample: () => Promise<{ loaded: number }>;
  runSearch: (input: { query: string; limit?: number }) => Promise<{ matched: number; total: number }>;
  addToScene: (ids: string[]) => { added: number; total: number };
  removeFromScene: (ids: string[]) => { removed: number; total: number };
  keepOnly: (input?: { ids?: string[] }) => { kept: number; removed: number; total: number };
  undo: () => boolean;
  redo: () => boolean;
  getImportModel: () => unknown;
  proposeImportModel: (input: { model: unknown }) => { ok: boolean; problems?: string[] };
  listProjects: (input?: { limit?: number; offset?: number }) => Promise<(ProjectRef & { current?: boolean })[]>;
  getProjectInfo: (id?: string) => Promise<Record<string, unknown>>;
  openProject: (id: string) => Promise<{ opened: string }>;
  createProject: (input: { label: string }) => Promise<ProjectRef>;
  renameProject: (input: { id: string; label: string }) => Promise<ProjectRef[]>;
  duplicateProject: (input: { id: string; label: string }) => Promise<ProjectRef>;
  deleteProject: (input: { id: string; confirm: string }) => Promise<ProjectRef[]>;
  /** Import a Neo4j subgraph into a new project (desktop engine only). */
  neo4jImport: (input: Neo4jImportInput & { open?: boolean }) => Promise<Neo4jImportResult>;
};

export type CanvasStateSnapshot = {
  selection: string[];
  view: unknown;
  dirty: number;
  sceneNodes: number;
  sceneEdges: number;
  analysis?: {
    kind: string;
    running: boolean;
    info: string;
    resultKind: string | null;
    hasResult: boolean;
    groupCount: number;
  } | null;
  perspectives?: number;
  groups?: number;
  layout?: string;
  hiddenTypes?: string[];
  hiddenRel?: string[];
  theme?: string;
};

declare global {
  interface Window {
    __graphCraftCommands?: Partial<CanvasCommands>;
    /** Live canvas fields, present only while Explorer is mounted. */
    __graphCraftCanvasState?: () => CanvasStateSnapshot | null;
  }
}

/**
 * Merging registry: App owns project commands, Explorer owns canvas
 * commands; each side unregisters only the keys it registered, so agents
 * keep project control on every route.
 */
export function registerCanvasCommands(cmds: Partial<CanvasCommands>) {
  if (typeof window === "undefined") return () => {};
  window.__graphCraftCommands = { ...window.__graphCraftCommands, ...cmds };
  const keys = Object.keys(cmds) as (keyof CanvasCommands)[];
  return () => {
    const cur = typeof window !== "undefined" ? window.__graphCraftCommands : undefined;
    if (!cur) return;
    for (const k of keys) {
      if ((cur as Record<string, unknown>)[k] === (cmds as Record<string, unknown>)[k]) {
        delete (cur as Record<string, unknown>)[k];
      }
    }
  };
}
