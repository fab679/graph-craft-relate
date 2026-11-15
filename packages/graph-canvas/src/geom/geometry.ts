/** Small 2D geometry: hulls, hit-testing, arrowheads. Shared by the renderers. */

export type P = [number, number];

/**
 * Camera padding: keeps the graph clear of the floating dock (bottom) and the
 * details panel (right, but only while it is actually open). The right column
 * is reserved on wide screens only, matching the workbench CSS breakpoint.
 */
export function viewPads(w: number, panelOpen: boolean) {
  // Reserve the floating legend column too: right on wide workbenches, left
  // on tablet/MD where the legend moves to the lower-left. When the detail
  // card is open on wide, the legend shifts left of it, so reserve both.
  const legend = 260;
  if (w > 1150) {
    return { l: 90, r: panelOpen ? 412 + legend : legend, t: 80, b: 150 };
  }
  return { l: panelOpen ? 90 : legend + 20, r: panelOpen && w > 900 ? 380 : 90, t: 80, b: 150 };
}

export function convexHull(pts: P[]): P[] {
  if (pts.length <= 2) return pts.slice();
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: P[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}
export function pointInPoly(x: number, y: number, poly: P[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function distSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
export const AR = new Float64Array(6);
/** arrow triangle at the target end into AR; direction comes from control point (cx,cy) to target (bx,by) */
export function arrow(bx: number, by: number, cx: number, cy: number, rt: number, len: number, wid: number) {
  let dx = bx - cx;
  let dy = by - cy;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return false;
  dx /= d;
  dy /= d;
  const tx = bx - dx * rt;
  const ty = by - dy * rt;
  const mx = tx - dx * len;
  const my = ty - dy * len;
  AR[0] = tx; AR[1] = ty;
  AR[2] = mx - dy * wid; AR[3] = my + dx * wid;
  AR[4] = mx + dy * wid; AR[5] = my - dx * wid;
  return true;
}
