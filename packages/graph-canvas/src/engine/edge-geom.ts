/** Shared edge geometry: straight lines, parallel fans, and self-loops.
 *  Used by the Canvas2D, WebGL, SVG and hit-testing paths so they agree. */
import type { EngineState } from "./state";
import type { E } from "../model/model";

export interface EdgeGeom {
  ax: number; ay: number;
  bx: number; by: number;
  cx: number; cy: number;
  curved: boolean;
  self: boolean;
}

/**
 * Geometry for one edge in screen space (k/vx/vy from the view) or world space
 * (k=1, vx=vy=0). Self-loops start and end on the node boundary, so the loop,
 * its arrowhead and its label sit outside the disc instead of inside it.
 */
export function edgeGeom(st: EngineState, e: E, k: number, vx: number, vy: number): EdgeGeom {
  const s = st.nodes[e.s];
  const t = st.nodes[e.t];
  const nx = s.x * k + vx, ny = s.y * k + vy;
  let ax = nx, ay = ny, bx = t.x * k + vx, by = t.y * k + vy;
  if (e.s === e.t) {
    const r = Math.max(6, s.r * k);
    const dir = e.curve < 0 ? -1 : 1;
    // A rounded loop above the disc: wide enough to read as a loop, not a spike.
    const m = (Math.abs(e.curve) || 46) * k + r * 0.4;
    ax = nx + dir * r * 0.7;
    ay = ny - r * 0.5;
    bx = nx - dir * r * 0.7;
    by = ny - r * 0.5;
    return {
      ax, ay, bx, by,
      cx: nx + dir * m * 1.1,
      cy: ny - (m * 1.25 + r * 0.4),
      curved: true,
      self: true,
    };
  }
  if (!e.curve) return { ax, ay, bx, by, cx: 0, cy: 0, curved: false, self: false };
  const d = Math.hypot(bx - ax, by - ay) || 1;
  return {
    ax, ay, bx, by,
    cx: (ax + bx) / 2 - ((by - ay) / d) * e.curve * 2.2 * k,
    cy: (ay + by) / 2 + ((bx - ax) / d) * e.curve * 2.2 * k,
    curved: true,
    self: false,
  };
}

/** Cheap viewport reject for the edge's bounding box (curve included). */
export function edgeCulled(st: EngineState, e: E, k: number, vx: number, vy: number, margin = 40): boolean {
  const s = st.nodes[e.s];
  const t = st.nodes[e.t];
  const ax = s.x * k + vx, ay = s.y * k + vy;
  const bx = t.x * k + vx, by = t.y * k + vy;
  if (!e.curve && e.s !== e.t) {
    if (Math.max(ax, bx) + margin < 0 || Math.min(ax, bx) - margin > st.w) return true;
    return Math.max(ay, by) + margin < 0 || Math.min(ay, by) - margin > st.h;
  }
  const g = edgeGeom(st, e, k, vx, vy);
  const x0 = Math.min(g.ax, g.bx, g.cx) - margin;
  const x1 = Math.max(g.ax, g.bx, g.cx) + margin;
  if (x1 < 0 || x0 > st.w) return true;
  const y0 = Math.min(g.ay, g.by, g.cy) - margin;
  const y1 = Math.max(g.ay, g.by, g.cy) + margin;
  return y1 < 0 || y0 > st.h;
}
