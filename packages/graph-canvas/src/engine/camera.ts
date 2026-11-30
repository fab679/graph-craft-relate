/** Camera: fit, zoom, pan, focus, world positions. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { viewPads } from "../geom/geometry";
import { invalidate } from "./render";
export function fit(st: EngineState) {
    st.autoFit = true;
    invalidate(st);
  }
  /** fit a world-space rectangle with padding */
export function fitRect(st: EngineState, x: number, y: number, w: number, h: number) {
    const pad = 80;
    const k = Math.min(8, Math.max(0.05, Math.min(st.w / Math.max(1, w + pad), st.h / Math.max(1, h + pad))));
    st.autoFit = false;
    st.fly = null;
    st.view.k = k;
    st.view.x = st.w / 2 - (x + w / 2) * k;
    st.view.y = st.h / 2 - (y + h / 2) * k;
    invalidate(st);
  }
  /** programmatic camera zoom (clamped), keeping the view centre fixed */
export function setZoom(st: EngineState, k: number) {
    const z = Math.min(8, Math.max(0.05, k));
    const cx = st.w / 2;
    const cy = st.h / 2;
    const wx = (cx - st.view.x) / st.view.k;
    const wy = (cy - st.view.y) / st.view.k;
    st.autoFit = false;
    st.fly = null;
    st.view.k = z;
    st.view.x = cx - wx * z;
    st.view.y = cy - wy * z;
    invalidate(st);
  }
  /** pan by screen pixels */
export function panBy(st: EngineState, dx: number, dy: number) {
    st.autoFit = false;
    st.fly = null;
    st.view.x += dx;
    st.view.y += dy;
    invalidate(st);
  }
  /** absolute camera pan (screen coordinates) */
export function panTo(st: EngineState, x: number, y: number) {
    st.autoFit = false;
    st.fly = null;
    st.view.x = x;
    st.view.y = y;
    invalidate(st);
  }
  /** fly the camera to a node (keeps the current zoom if it is already close) */
export function focusNode(st: EngineState, id: string, minZoom = 1.2) {
    const n = st.nodes.find((q) => q.id === id);
    if (!n) return;
    const k = Math.max(st.view.k, minZoom);
    st.autoFit = false;
    const { l, r } = viewPads(st.w, st.panelOpen);
    const cx = l + (st.w - l - r) / 2;
    st.fly = { k, x: cx - n.x * k, y: st.h / 2 - n.y * k };
    invalidate(st);
  }
export function getPositions(st: EngineState, ids?: string[]): Record<string, { x: number; y: number }> {
    const want = ids ? new Set(ids) : null;
    const out: Record<string, { x: number; y: number }> = {};
    for (const n of st.nodes) if (!want || want.has(n.id)) out[n.id] = { x: n.x, y: n.y };
    return out;
  }

export function getView(st: EngineState) {
  return { x: st.view.x, y: st.view.y, k: st.view.k };
}

/** Viewport size in CSS pixels (the screen space the view maps onto). */
export function viewportSize(st: EngineState) {
  return { w: st.w, h: st.h };
}

/** Ids whose centers fall inside the current viewport (32px margin). */
export function visibleIds(st: EngineState): string[] {
  const { x: vx, y: vy, k } = st.view;
  const m = 32;
  const out: string[] = [];
  for (const n of st.nodes) {
    const sx = n.x * k + vx, sy = n.y * k + vy;
    if (sx >= -m && sy >= -m && sx <= st.w + m && sy <= st.h + m) out.push(n.id);
  }
  return out;
}

export function setView(st: EngineState, v: { x: number; y: number; k: number }) {
  st.autoFit = false;
  st.fly = null;
  st.view.x = v.x;
  st.view.y = v.y;
  st.view.k = Math.min(8, Math.max(0.05, v.k || 1));
  invalidate(st);
}

export function fitTarget(st: EngineState) {
    if (!st.nodes.length) return { x: st.w / 2, y: st.h / 2, k: 1 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    let padNode = 0;
    for (const n of st.nodes) {
      if (n.x < x0) x0 = n.x;
      if (n.x > x1) x1 = n.x;
      if (n.y < y0) y0 = n.y;
      if (n.y > y1) y1 = n.y;
      if (n.r > padNode) padNode = n.r;
    }
    // include discs and the extra height of self-loop arcs so they are not clipped
    const looped = new Set<number>();
    for (const e of st.edges) if (e.s === e.t) looped.add(e.s);
    let loopPad = 0;
    for (const i of looped) loopPad = Math.max(loopPad, 46 + st.nodes[i].r * 1.6);
    x0 -= padNode; x1 += padNode;
    y0 -= padNode + loopPad; y1 += padNode;
    // keep nodes clear of the floating dock at the bottom and the details panel on the right (when open)
    const { l: padL, r: padR, t: padT, b: padB } = viewPads(st.w, st.panelOpen);
    const availW = Math.max(120, st.w - padL - padR);
    const availH = Math.max(120, st.h - padT - padB);
    const k = Math.min(st.geo ? 60 : 2, availW / Math.max(1, x1 - x0), availH / Math.max(1, y1 - y0));
    return {
      k,
      x: padL + availW / 2 - ((x0 + x1) / 2) * k,
      y: padT + availH / 2 - ((y0 + y1) / 2) * k,
    };
  }
  /** move a node to a world position and pin it there */
export function moveNode(st: EngineState, id: string, x: number, y: number) {
    const n = st.nodes.find((q) => q.id === id);
    if (!n) return;
    n.x = n.tx = x;
    n.y = n.ty = y;
    n.vx = 0;
    n.vy = 0;
    n.fixed = true;
    invalidate(st);
  }
