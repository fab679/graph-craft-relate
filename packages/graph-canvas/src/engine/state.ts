/** Shared mutable state for the engine modules (formerly GraphEngine's private fields). */
import { ForceSim } from "../sim/force-sim";
import { FBuf } from "../style/shaders";
import type { P } from "../geom/geometry";
import type { E, Focus, N, ROverlay } from "../model/model";
import type {
  EngineCallbacks,
  GroupInput,
  LayoutKind,
  NodeStyle,
  NoteSummary,
  RenderMode,
  RenderModeSetting,
  SelectShape,
  Theme,
  Tool,
} from "../model/types";

export interface EngineState {
  host: HTMLElement;
  bgCanvas: HTMLCanvasElement;
  glCanvas: HTMLCanvasElement;
  cvCanvas: HTMLCanvasElement;
  offCanvas: HTMLCanvasElement;
  bg: CanvasRenderingContext2D;
  ctx: CanvasRenderingContext2D;
  off: CanvasRenderingContext2D;
  gl: WebGLRenderingContext | null;
  progLine: WebGLProgram;
  progNode: WebGLProgram;
  bufLineGL: WebGLBuffer;
  bufTriGL: WebGLBuffer;
  bufNodeGL: WebGLBuffer;
  lineBuf: FBuf;
  triBuf: FBuf;
  nodeBuf: FBuf;

  nodes: N[];
  edges: E[];
  adj: number[][];
  edgeIndex: Map<string, number>;
  edgeKey: string;
  edgesByType: Map<string, number[]>;
  colorOf: Record<string, string>;
  typeStyles: Record<string, NodeStyle>;
  nodeStyles: Record<string, NodeStyle>;
  edgeTypeStyles: Record<string, { color?: string }>;
  /** rotation of the automatic type/edge palettes (restyle-all dial) */
  colorOffset: number;
  /** resolved stable-incremental autos (customs win, legacy palette is fallback) */
  autoNodeColors: Record<string, string>;
  autoEdgeColors: Record<string, string>;
  imgCache: Map<string, HTMLImageElement | null>;
  imgLoading: number;
  imgTried: Set<string>;
  /** hosts whose CORS attempt failed: later images skip straight to the plain load */
  imgNoCors: Set<string>;
  tiles: Map<string, HTMLImageElement | null>;
  tilesLoading: number;
  noteMap: Record<string, NoteSummary>;
  sim: ForceSim;
  worker: Worker | null;
  fly: { x: number; y: number; k: number } | null;
  geo: { cu: number; cv: number; scale: number } | null;
  /** ids of nodes currently pinned to map spots (geo.rs: fixed = located || pinned) */
  geoLocated: Set<string>;
  basemap: boolean;
  iconCache: Map<string, Path2D>;

  theme: Theme;
  setting: RenderModeSetting;
  mode: RenderMode;
  glOk: boolean | null;
  tool: Tool;
  shape: SelectShape;
  layoutKind: LayoutKind;
  layoutAnim: boolean;
  hops: number;
  hideOthers: boolean;

  pinnedIds: Set<string>;
  pinnedList: number[];
  groups: GroupInput[];
  groupIdx: number[][];
  ov: ROverlay | null;

  selected: number;
  selectedId: string | null;
  selection: Set<number>;
  selectionIds: Set<string>;
  selectedEdge: number;
  selectedEdgeId: string | null;
  hover: number;
  hoverEdge: number;
  mouse: { x: number; y: number };
  lasso: P[] | null;
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  link: { src: number; x: number; y: number; target: number } | null;
  dragging: boolean;
  focus: Focus;
  focusKey: string;
  topo: number;
  groupLabels: { x: number; y: number; name: string; color: string; description: string }[];

  w: number;
  h: number;
  dpr: number;
  view: { x: number; y: number; k: number };
  alpha: number;
  autoFit: boolean;
  panelOpen: boolean;
  raf: number;
  dirty: boolean;
  frames: number;
  lastFpsT: number;
  fps: number;
  ro: ResizeObserver | null;
  cb: EngineCallbacks;
  destroyed: boolean;
}

export function createState(host: HTMLElement, cb: EngineCallbacks): EngineState {
  const bgCanvas = document.createElement("canvas");
  const glCanvas = document.createElement("canvas");
  const cvCanvas = document.createElement("canvas");
  const offCanvas = document.createElement("canvas");
  return {
    host,
    bgCanvas,
    glCanvas,
    cvCanvas,
    offCanvas,
    bg: bgCanvas.getContext("2d")!,
    ctx: cvCanvas.getContext("2d")!,
    off: offCanvas.getContext("2d")!,
    gl: null,
    progLine: undefined as unknown as WebGLProgram,
    progNode: undefined as unknown as WebGLProgram,
    bufLineGL: undefined as unknown as WebGLBuffer,
    bufTriGL: undefined as unknown as WebGLBuffer,
    bufNodeGL: undefined as unknown as WebGLBuffer,
    lineBuf: new FBuf(),
    triBuf: new FBuf(),
    nodeBuf: new FBuf(),

    nodes: [],
    edges: [],
    adj: [],
    edgeIndex: new Map(),
    edgeKey: "",
    edgesByType: new Map(),
    colorOf: {},
    typeStyles: {},
    nodeStyles: {},
    edgeTypeStyles: {},
    colorOffset: 0,
    autoNodeColors: {},
    autoEdgeColors: {},
    imgCache: new Map(),
    imgLoading: 0,
    imgTried: new Set(),
    imgNoCors: new Set(),
    tiles: new Map(),
    tilesLoading: 0,
    noteMap: {},
    sim: new ForceSim(),
    worker: null,
    fly: null,
    geo: null,
    geoLocated: new Set(),
    basemap: true,
    iconCache: new Map(),

    theme: "light",
    setting: "auto",
    mode: "canvas",
    glOk: null,
    tool: "pointer",
    shape: "box",
    layoutKind: "force",
    layoutAnim: false,
    hops: 1,
    hideOthers: false,

    pinnedIds: new Set(),
    pinnedList: [],
    groups: [],
    groupIdx: [],
    ov: null,

    selected: -1,
    selectedId: null,
    selection: new Set(),
    selectionIds: new Set(),
    selectedEdge: -1,
    selectedEdgeId: null,
    hover: -1,
    hoverEdge: -1,
    mouse: { x: 0, y: 0 },
    lasso: null,
    box: null,
    link: null,
    dragging: false,
    focus: { set: null, hide: null, fid: -1 },
    focusKey: "",
    topo: 0,
    groupLabels: [],

    w: 1,
    h: 1,
    dpr: 1,
    view: { x: 0, y: 0, k: 1 },
    alpha: 1,
    autoFit: true,
    panelOpen: false,
    raf: 0,
    dirty: true,
    frames: 0,
    lastFpsT: performance.now(),
    fps: 0,
    ro: null,
    cb,
    destroyed: false,
  };
}
