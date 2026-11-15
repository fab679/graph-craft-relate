import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  GraphEngine,
  type EdgeInput,
  type EngineCallbacks,
  type GroupInput,
  type LayoutKind,
  type NodeInput,
  type NodeStyle,
  type NoteSummary,
  type Overlay,
  type RenderModeSetting,
  type SelectShape,
  type Theme,
  type Tool,
} from "../index";

export interface GraphCanvasHandle {
  fit: () => void;
  applyLayout: (kind: LayoutKind) => void;
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  setSelection: (ids: string[]) => void;
  getSelection: () => string[];
  getView: () => { x: number; y: number; k: number };
  setView: (v: { x: number; y: number; k: number }) => void;
  viewportSize: () => { w: number; h: number };
  visibleIds: () => string[];
  focusNode: (id: string) => void;
  setZoom: (k: number) => void;
  panBy: (dx: number, dy: number) => void;
  panTo: (x: number, y: number) => void;
  fitRect: (x: number, y: number, w: number, h: number) => void;
  moveNode: (id: string, x: number, y: number) => void;
  getPositions: (ids?: string[]) => Record<string, { x: number; y: number }>;
  geoCount: () => number;
  exportPNG: () => Promise<Blob | null>;
  exportSVG: () => string;
}

interface Props extends EngineCallbacks {
  nodes: NodeInput[];
  edges: EdgeInput[];
  theme: Theme;
  mode: RenderModeSetting;
  tool?: Tool;
  selectShape?: SelectShape;
  /** neighbourhood depth around the selected node (0 = off) */
  hops?: number;
  hideOthers?: boolean;
  pinned?: string[];
  groups?: GroupInput[];
  overlay?: Overlay | null;
  typeStyles?: Record<string, NodeStyle>;
  nodeStyles?: Record<string, NodeStyle>;
  edgeTypeStyles?: Record<string, { color?: string }>;
  /** rotation of the automatic palettes (restyle-all dial) */
  paletteOffset?: number;
  /** resolved stable-incremental autos (customs win, legacy palette is fallback) */
  autoNodeColors?: Record<string, string>;
  autoEdgeColors?: Record<string, string>;
  notes?: Record<string, NoteSummary>;
  basemap?: boolean;
  /** details panel visible: fit/focus reserve the right column */
  panelOpen?: boolean;
  className?: string;
}

export const GraphCanvas = forwardRef<GraphCanvasHandle, Props>(function GraphCanvas(props, ref) {
  const { nodes, edges, theme, mode, tool = "pointer", selectShape = "box", hops = 1, hideOthers = false, pinned, groups, overlay, typeStyles, nodeStyles, edgeTypeStyles, paletteOffset = 0, autoNodeColors, autoEdgeColors, notes, basemap = true, panelOpen = false, className } = props;
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<GraphEngine | null>(null);
  const cbs = useRef(props);
  cbs.current = props;

  // create once; declared first so it runs before the prop-sync effects below
  useEffect(() => {
    const e = new GraphEngine(host.current!, {
      onSelect: (n) => cbs.current.onSelect?.(n),
      onSelectEdge: (id) => cbs.current.onSelectEdge?.(id),
      onSelection: (ids) => cbs.current.onSelection?.(ids),
      onAddNode: (p) => cbs.current.onAddNode?.(p),
      onConnect: (s, t) => cbs.current.onConnect?.(s, t),
      onTogglePin: (id) => cbs.current.onTogglePin?.(id),
      onOpenDetails: (kind, id) => cbs.current.onOpenDetails?.(kind, id),
      onCtrlSelect: (id) => cbs.current.onCtrlSelect?.(id),
      onContextMenu: (info) => cbs.current.onContextMenu?.(info),
      onStats: (s) => cbs.current.onStats?.(s),
    });
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    engine.current?.setTheme(theme);
  }, [theme]);
  useEffect(() => {
    engine.current?.setPaletteOffset(paletteOffset);
  }, [paletteOffset]);
  useEffect(() => {
    engine.current?.setAutoColors(autoNodeColors ?? {}, autoEdgeColors ?? {});
  }, [autoNodeColors, autoEdgeColors]);
  useEffect(() => {
    engine.current?.setMode(mode);
  }, [mode]);
  useEffect(() => {
    engine.current?.setTool(tool);
  }, [tool]);
  useEffect(() => {
    engine.current?.setSelectShape(selectShape);
  }, [selectShape]);
  useEffect(() => {
    engine.current?.setHops(hops, hideOthers);
  }, [hops, hideOthers]);
  useEffect(() => {
    engine.current?.setPinned(pinned ?? []);
  }, [pinned]);
  useEffect(() => {
    engine.current?.setMode(mode);
    engine.current?.setData(nodes, edges);
    // pinned / groups / overlay depend on the node set, so re-apply after data changes
    engine.current?.setPinned(pinned ?? []);
    engine.current?.setGroups(groups ?? []);
    engine.current?.setOverlay(overlay ?? null);
  }, [nodes, edges]);
  useEffect(() => {
    engine.current?.setGroups(groups ?? []);
  }, [groups]);
  useEffect(() => {
    engine.current?.setOverlay(overlay ?? null);
  }, [overlay]);
  useEffect(() => {
    engine.current?.setTypeStyles(typeStyles ?? {});
  }, [typeStyles]);
  useEffect(() => {
    engine.current?.setNodeStyles(nodeStyles ?? {});
  }, [nodeStyles]);
  useEffect(() => {
    engine.current?.setEdgeTypeStyles(edgeTypeStyles ?? {});
  }, [edgeTypeStyles]);
  useEffect(() => {
    engine.current?.setBasemap(basemap);
  }, [basemap]);
  useEffect(() => {
    engine.current?.setPanelOpen(panelOpen);
  }, [panelOpen]);
  useEffect(() => {
    engine.current?.setNotes(notes ?? {});
  }, [notes, nodes]);

  useImperativeHandle(ref, () => ({
    fit: () => engine.current?.fit(),
    applyLayout: (k) => engine.current?.applyLayout(k),
    selectNode: (id) => engine.current?.selectNode(id),
    selectEdge: (id) => engine.current?.selectEdge(id),
    setSelection: (ids) => engine.current?.setSelection(ids),
    getSelection: () => engine.current?.getSelection() ?? [],
    getView: () => engine.current?.getView() ?? { x: 0, y: 0, k: 1 },
    setView: (v) => engine.current?.setView(v),
    viewportSize: () => engine.current?.viewportSize() ?? { w: 0, h: 0 },
    visibleIds: () => engine.current?.visibleIds() ?? [],
    focusNode: (id) => engine.current?.focusNode(id),
    setZoom: (k) => engine.current?.setZoom(k),
    panBy: (dx, dy) => engine.current?.panBy(dx, dy),
    panTo: (x, y) => engine.current?.panTo(x, y),
    fitRect: (x, y, w, h) => engine.current?.fitRect(x, y, w, h),
    moveNode: (id, x, y) => engine.current?.moveNode(id, x, y),
    getPositions: (ids) => engine.current?.getPositions(ids) ?? {},
    geoCount: () => engine.current?.geoCount() ?? 0,
    exportPNG: () => engine.current?.exportPNG() ?? Promise.resolve(null),
    exportSVG: () => engine.current?.exportSVG() ?? "",
  }));

  return <div ref={host} className={className} style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", touchAction: "none" }} />;
});
