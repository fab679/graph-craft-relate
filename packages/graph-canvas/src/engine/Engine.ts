/**
 * Purpose-built graph engine with two switchable renderers (WebGL / Canvas2D).
 * No D3, Sigma, vis or KeyLines: layout, rendering, picking and camera live here.
 *
 * Canvas stack (bottom -> top):
 *   back   : group bubbles, path / wave glow, selected-edge glow   (2D)
 *   webgl  : edges, arrowheads, nodes                              (WebGL, optional)
 *   front  : canvas-mode drawing, icons/photos, labels, effects, tools (2D, receives input)
 *
 * This class is the public shell: it owns the EngineState and delegates to the
 * focused modules next to it (data, camera, layouts, render*, interaction,
 * assets, export, focus). Behaviour is unchanged from the original engine.ts.
 */
import { createState, type EngineState } from "./state";
import * as data from "./data";
import * as camera from "./camera";
import * as layouts from "./layouts";
import * as render from "./render";
import * as interaction from "./interaction";
import * as xport from "./export";
import type {
  EdgeInput,
  EngineCallbacks,
  GroupInput,
  LayoutKind,
  NodeInput,
  NodeStyle,
  NoteSummary,
  Overlay,
  RenderModeSetting,
  SelectShape,
  Theme,
  Tool,
} from "../model/types";

export class GraphEngine {
  private st: EngineState;

  constructor(host: HTMLElement, cb: EngineCallbacks = {}) {
    const st = createState(host, cb);
    this.st = st;
    for (const c of [st.bgCanvas, st.glCanvas, st.cvCanvas]) {
      c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
      host.appendChild(c);
    }
    st.cvCanvas.style.touchAction = "none";
    interaction.bind(st);
    st.ro = new ResizeObserver(() => render.resize(st));
    st.ro.observe(host);
    render.resize(st);
  }

  /* ------------------------------------------------------------ public API */

  setData(nodes: NodeInput[], edges: EdgeInput[]) {
    data.setData(this.st, nodes, edges);
  }
  setTheme(t: Theme) {
    this.st.theme = t;
    data.restyle(this.st);
  }
  setPaletteOffset(o: number) {
    this.st.colorOffset = o;
    data.restyle(this.st);
  }
  setAutoColors(nodes: Record<string, string>, edges: Record<string, string>) {
    this.st.autoNodeColors = nodes;
    this.st.autoEdgeColors = edges;
    data.restyle(this.st);
  }
  setMode(m: RenderModeSetting) {
    this.st.setting = m;
    render.applyMode(this.st);
    render.invalidate(this.st);
  }
  /** defaults per node type */
  setTypeStyles(styles: Record<string, NodeStyle>) {
    this.st.typeStyles = styles;
    data.restyle(this.st);
  }
  /** overrides per node id */
  setNodeStyles(styles: Record<string, NodeStyle>) {
    this.st.nodeStyles = styles;
    data.restyle(this.st);
  }
  /** colour overrides per relationship type */
  setEdgeTypeStyles(styles: Record<string, { color?: string }>) {
    this.st.edgeTypeStyles = styles;
    data.restyle(this.st);
  }
  setTool(t: Tool) {
    this.st.tool = t;
    this.st.lasso = this.st.box = this.st.link = null;
    interaction.updateCursor(this.st);
    render.invalidate(this.st);
  }
  setSelectShape(s: SelectShape) {
    this.st.shape = s;
  }
  /** hops = neighbourhood depth around the selected node (0 turns focus off) */
  setHops(hops: number, hideOthers: boolean) {
    layouts.setHops(this.st, hops, hideOthers);
  }
  /** whether the details panel is visible (fit/focus keep clear of it) */
  setPanelOpen(open: boolean) {
    this.st.panelOpen = open;
  }
  setPinned(ids: string[]) {
    layouts.setPinned(this.st, ids);
  }
  setGroups(groups: GroupInput[]) {
    data.setGroups(this.st, groups);
  }
  setOverlay(o: Overlay | null) {
    data.setOverlay(this.st, o);
  }
  applyLayout(kind: LayoutKind) {
    layouts.applyLayout(this.st, kind);
  }
  selectNode(id: string | null) {
    interaction.selectNode(this.st, id);
  }
  selectEdge(id: string | null) {
    interaction.selectEdge(this.st, id);
  }
  setSelection(ids: string[]) {
    interaction.setSelection(this.st, ids);
  }
  fit() {
    camera.fit(this.st);
  }
  relayout() {
    layouts.relayout(this.st);
  }
  setNotes(map: Record<string, NoteSummary>) {
    this.st.noteMap = map;
    data.restyle(this.st);
  }
  setBasemap(on: boolean) {
    this.st.basemap = on;
    render.invalidate(this.st);
  }
  /** fly the camera to a node (keeps the current zoom if it is already close) */
  focusNode(id: string, minZoom = 1.2) {
    camera.focusNode(this.st, id, minZoom);
  }
  getPositions(ids?: string[]): Record<string, { x: number; y: number }> {
    return camera.getPositions(this.st, ids);
  }
  getView() {
    return camera.getView(this.st);
  }
  viewportSize() {
    return camera.viewportSize(this.st);
  }
  visibleIds() {
    return camera.visibleIds(this.st);
  }
  setView(v: { x: number; y: number; k: number }) {
    camera.setView(this.st, v);
  }
  getSelection(): string[] {
    return [...this.st.selectionIds];
  }
  setZoom(k: number) {
    camera.setZoom(this.st, k);
  }
  panBy(dx: number, dy: number) {
    camera.panBy(this.st, dx, dy);
  }
  panTo(x: number, y: number) {
    camera.panTo(this.st, x, y);
  }
  fitRect(x: number, y: number, w: number, h: number) {
    camera.fitRect(this.st, x, y, w, h);
  }
  moveNode(id: string, x: number, y: number) {
    camera.moveNode(this.st, id, x, y);
  }
  geoCount() {
    return layouts.geoCount(this.st);
  }
  exportPNG(): Promise<Blob | null> {
    return xport.exportPNG(this.st);
  }
  exportSVG(): string {
    return xport.exportSVG(this.st);
  }

  destroy() {
    const st = this.st;
    st.destroyed = true;
    st.worker?.terminate();
    cancelAnimationFrame(st.raf);
    st.ro?.disconnect();
    for (const c of [st.bgCanvas, st.glCanvas, st.cvCanvas]) c.replaceWith();
  }
}
