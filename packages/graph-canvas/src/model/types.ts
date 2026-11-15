/** Public types for the graph engine: inputs, overlays, callbacks. */

export type Theme = "light" | "dark";
export type RenderMode = "webgl" | "canvas";
export type RenderModeSetting = RenderMode | "auto";
export type Tool = "pointer" | "select" | "connect" | "add";
export type SelectShape = "lasso" | "box";
export type LayoutKind = "force" | "atlas" | "circular" | "grid" | "radial" | "tree" | "treeH" | "concentric" | "cluster" | "geo" | "timeline" | "bipartite";

export const LAYOUTS: { id: LayoutKind; label: string }[] = [
  { id: "force", label: "Force" },
  { id: "atlas", label: "Atlas" },
  { id: "circular", label: "Circular" },
  { id: "grid", label: "Grid" },
  { id: "radial", label: "Radial from selection" },
  { id: "tree", label: "Hierarchy ↓" },
  { id: "treeH", label: "Hierarchy →" },
  { id: "concentric", label: "Concentric by degree" },
  { id: "cluster", label: "Clusters by type" },
  { id: "bipartite", label: "Bipartite (two columns)" },
  { id: "geo", label: "Map (lat / lng)" },
  { id: "timeline", label: "Timeline (by date)" },
];

export interface NodeStyle {
  /** "#rrggbb" fill colour */
  color?: string;
  /** key of ICONS, or "" to force no icon */
  icon?: string;
  /** image URL drawn inside the node, or "" to force no image */
  image?: string;
  /** secondary text shown under the label */
  caption?: string;
  /** node property whose value supplies the image when no explicit image is set */
  imageProp?: string;
}
export interface NodeInput extends NodeStyle {
  id: string;
  label: string;
  type: string;
  /** optional start position (world units) */
  x?: number;
  y?: number;
  properties?: Record<string, string>;
  /** optional dense vector (same dimension for every embedded node in a graph) */
  embedding?: number[];
}
export interface EdgeInput {
  id?: string;
  source: string;
  target: string;
  /** relationship type */
  label?: string;
  properties?: Record<string, string>;
}
export interface GroupInput {
  id: string;
  name: string;
  color: string;
  nodeIds: string[];
  /** one-line caption drawn under the group pill ("" = none) */
  description?: string;
}
/** Visual result of an algorithm, all keyed by node / edge id. */
export interface Overlay {
  nodeColors?: Record<string, string>;
  nodeScale?: Record<string, number>;
  pathNodes?: string[];
  pathEdges?: string[];
  /** several highlighted paths (all shortest / k shortest); the first is the primary one */
  paths?: { nodes: string[]; edges: string[] }[];
  wave?: { source: string; levels: Record<string, number> };
  /** radius-search circles, drawn on the geo layout */
  geoCircles?: { lat: number; lon: number; km: number }[];
}
export interface EngineStats {
  fps: number;
  nodes: number;
  edges: number;
  mode: RenderMode;
  settling: boolean;
  /** WebGL usable (null = never attempted, e.g. small graphs on canvas) */
  gl: boolean | null;
}
export interface NoteSummary {
  count: number;
  latest: string;
}
export interface EngineCallbacks {
  onSelect?: (node: { id: string; label: string; type: string } | null) => void;
  onSelectEdge?: (id: string | null) => void;
  onSelection?: (ids: string[]) => void;
  onAddNode?: (pos: { x: number; y: number }) => void;
  onConnect?: (sourceId: string, targetId: string) => void;
  onTogglePin?: (id: string) => void;
  /** double-clicked a node or edge: open its details panel */
  onOpenDetails?: (kind: "node" | "edge", id: string) => void;
  /** ctrl/cmd-clicked a node without dragging: pick it as a path end */
  onCtrlSelect?: (id: string) => void;
  /** right-click: open a context menu (client coords + world coords + hit node/edge) */
  onContextMenu?: (info: { x: number; y: number; world: { x: number; y: number }; node: { id: string; label: string; type: string } | null; edgeId: string | null }) => void;
  onStats?: (s: EngineStats) => void;
}
