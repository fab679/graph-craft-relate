/** Shared constants: actions, palettes, panels, themes. */
import type { Inspection } from "../store";

export const ACTIONS = ["Clear Scene", "Undo", "Redo", "Inspect", "Expand selection", "Select related nodes", "Shortest path", "Dismiss", "Dismiss others", "Keep selected only",
  "Dismiss single nodes", "Delete selected permanently", "Invert selection", "Select all", "Fit to selection", "Refresh Data", "Copy link"];
export const PALETTE = ["#4c8bf5", "#f5a623", "#50c878", "#e85d75", "#a78bfa", "#2dd4bf", "#f472b6", "#facc15"];
export const GROUP_COLORS = ["#6366f1", "#f97316", "#10b981", "#ec4899", "#8b5cf6", "#eab308", "#06b6d4"];

export const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const EMPTY_PINNED: string[] = [];
/** Hard ceiling for a rendered scene; larger graphs need a subset/search. */
export const MAX_SCENE_NODES = 10000;

export type Ctx = { x: number; y: number; id?: string; groups?: Inspection["groups"]; edge?: { source: string; target: string; pred: string } };
/** Saved perspective: scene data + view state (v1/v2 extend v0 ids/pos). */
export type Scene = {
  version?: 1 | 2 | 3;
  name: string;
  ids: string[];
  pos: Record<string, [number, number]>;
  /** optional embedded node/edge data (v3): fills props the database lacks on import */
  snapshot?: {
    nodes: { id: string; cat: string; labels?: string[]; props: Record<string, unknown> }[];
    edges: { source: string; target: string; pred: string; facets?: Record<string, unknown> }[];
  };
  view?: { x: number; y: number; k: number };
  selection?: string[];
  layout?: string;
  basemap?: boolean;
  hops?: number;
  hideOthers?: boolean;
  hiddenTypes?: string[];
  hiddenRel?: string[];
  style?: Record<string, unknown>;
  relStyle?: Record<string, { color?: string }>;
  groups?: unknown[];
  collapsed?: Record<string, { x: number; y: number }>;
  groupVis?: Record<string, string>;
  time?: { on: boolean; key: string; from: number; to: number };
  pathRel?: string[];
  notes?: string;
  annotations?: Record<string, string>;
  analysis?: { kind: string; params?: Record<string, unknown>; info?: string; at?: number; stats?: Record<string, unknown>; limitations?: string[]; result?: unknown };
};
export type Panel = null | "layout" | "focus" | "analyze" | "time" | "groups" | "scenes" | "settings" | "help" | "schema" | "agents" | "layers";

export const PANEL_TITLES: Record<Exclude<Panel, null>, string> = {
  layout: "Layout", focus: "Focus", analyze: "Analyze", time: "Timeline", groups: "Groups",
  scenes: "Scenes", settings: "Settings", help: "Help", schema: "Schema", agents: "Agents",
  layers: "Layers",
};

export type ThemeChoice = "system" | "light" | "dark";
export const THEME_ORDER: ThemeChoice[] = ["system", "light", "dark"];
export const THEME_ICONS = { system: "monitor", light: "sun", dark: "moon" } as const;
export type Accent = "indigo" | "forest" | "sunset";
export const ACCENT_ORDER: Accent[] = ["indigo", "forest", "sunset"];

/** Canvas-level super-node prefix (collapsed groups). */
export const GROUP_PREFIX = "group:";
/** Window event carrying an opened perspective file ({ name, text }). */
export const OPEN_FILE_EVENT = "graph-craft:open-file";
/** Window event fired when the open project changes ({ id }); App remounts. */
export const PROJECT_CHANGED_EVENT = "graph-craft:project-changed";
/** Registry changed (MCP or another surface): refresh project lists. */
export const PROJECTS_CHANGED_EVENT = "graph-craft:projects-changed";
/** The store runner was reopened: retry schema load/hydration. */
export const STORE_RELOAD_EVENT = "graph-craft:store-reload";
/** Window event asking Explorer for a close verdict ({ handled, resolve }); unhandled resolves true. */
export const CLOSE_REQUESTED_EVENT = "graph-craft:close-requested";
/** Window event from Explorer approving the pending quit (after sync/discard completes). */
export const QUIT_APPROVED_EVENT = "graph-craft:quit-approved";
