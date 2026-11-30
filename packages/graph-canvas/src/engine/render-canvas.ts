/** Canvas2D renderer: edges, nodes, faces. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { AR, P, arrow } from "../geom/geometry";
import { E, N } from "../model/model";
import { THEME, onColor } from "../style/theme";
import { getImage, iconPath } from "./assets";
import { edgeShown, isHot } from "./focus";
import { edgeCulled, edgeGeom } from "./edge-geom";

export function drawCanvas(st: EngineState) {
    const ctx = st.ctx;
    const th = THEME[st.theme];
    const { x: vx, y: vy, k } = st.view;
    const ns = st.nodes;
    const fs = st.focus.set;
    const hide = st.focus.hide;

    for (const pass of [0, 1]) {
      if (pass === 1 && !fs) break;
      for (const [, list] of st.edgesByType) {
        ctx.beginPath();
        let any = false;
        for (const ei of list) {
          const e = st.edges[ei];
          if (!edgeShown(st, e) || isHot(st, e) !== (pass === 1)) continue;
          if (edgeCulled(st, e, k, vx, vy)) continue;
          trace(st, ctx, e);
          any = true;
        }
        if (!any) continue;
        ctx.globalAlpha = pass === 1 ? 1 : fs ? th.dim + 0.1 : 0.9;
        ctx.strokeStyle = st.edges[list[0]].fc;
        ctx.lineWidth = pass === 1 ? 1.9 : 1.2;
        ctx.stroke();
      }
    }

    // arrowheads
    if (k > 0.35) {
      for (const pass of [0, 1]) {
        if (pass === 1 && !fs) break;
        for (const [, list] of st.edgesByType) {
          ctx.beginPath();
          let any = false;
          for (const ei of list) {
            const e = st.edges[ei];
            if (!edgeShown(st, e) || isHot(st, e) !== (pass === 1)) continue;
            const s = ns[e.s], t = ns[e.t];
            let bx = t.x * k + vx, by = t.y * k + vy;
            let fx = s.x * k + vx, fy = s.y * k + vy;
            const self = e.s === e.t;
            if (self || e.curve) {
              const g = edgeGeom(st, e, k, vx, vy);
              bx = g.bx; by = g.by;
              fx = g.cx; fy = g.cy;
            }
            if (!self && Math.hypot(bx - fx, by - fy) < t.r * k + s.r * k + 9) continue;
            if (!arrow(bx, by, fx, fy, self ? 2 : t.r * k, 8, 3.6)) continue;
            ctx.moveTo(AR[0], AR[1]);
            ctx.lineTo(AR[2], AR[3]);
            ctx.lineTo(AR[4], AR[5]);
            ctx.closePath();
            any = true;
          }
          if (!any) continue;
          ctx.globalAlpha = pass === 1 ? 1 : fs ? th.dim + 0.1 : 0.7;
          ctx.fillStyle = st.edges[list[0]].fc;
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    // relationship labels, rotated along the edge (LOD: skip when zoomed out or dense)
    const lodDense = st.nodes.length > 2500 || st.edges.length > 4000;
    const showEdgeLabels = k > (lodDense ? 1.4 : 1.25) && st.edges.length < (lodDense ? 400 : 900);
    if (showEdgeLabels) {
      ctx.font = "500 9.5px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      for (const e of st.edges) {
        if (!e.label || !edgeShown(st, e)) continue;
        if (fs && !isHot(st, e)) continue;
        const s = ns[e.s], t = ns[e.t];
        const self = e.s === e.t;
        const ax = s.x * k + vx, ay = s.y * k + vy, bx = t.x * k + vx, by = t.y * k + vy;
        if (!self && Math.hypot(bx - ax, by - ay) < (lodDense ? 90 : 70)) continue;
        const [mx, my] = edgePoint(st, e, e.s, 0.5);
        let ang = self ? 0 : Math.atan2(by - ay, bx - ax);
        if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
        ctx.save();
        ctx.translate(mx, self ? my - 4 : my);
        ctx.rotate(ang);
        ctx.lineJoin = "round";
        ctx.lineWidth = 3;
        ctx.strokeStyle = th.halo;
        ctx.strokeText(e.label, 0, -2);
        ctx.fillStyle = e.fc;
        ctx.fillText(e.label, 0, -2);
        ctx.restore();
      }
    }

    for (let i = 0; i < ns.length; i++) {
      if (hide && !hide.has(i)) continue;
      const n = ns[i];
      const x = n.x * k + vx, y = n.y * k + vy, r = n.r * k;
      if (x < -r || y < -r || x > st.w + r || y > st.h + r) continue;
      ctx.globalAlpha = fs && !fs.has(i) ? th.dim + 0.1 : 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = n.cc;
      ctx.fill();
      ctx.lineWidth = Math.max(1, r * 0.14);
      ctx.strokeStyle = th.ring;
      ctx.stroke();
      drawFace(st, n, x, y, r);
    }
    ctx.globalAlpha = 1;
  }

export function trace(st: EngineState, ctx: CanvasRenderingContext2D, e: E) {
    const { x: vx, y: vy, k } = st.view;
    const s = st.nodes[e.s];
    const t = st.nodes[e.t];
    const ax = s.x * k + vx, ay = s.y * k + vy;
    ctx.moveTo(ax, ay);
    // Fast path: most edges are straight. Only curves/self-loops need geometry.
    if (e.s !== e.t && !e.curve) {
      ctx.lineTo(t.x * k + vx, t.y * k + vy);
      return;
    }
    const g = edgeGeom(st, e, k, vx, vy);
    ctx.quadraticCurveTo(g.cx, g.cy, g.bx, g.by);
  }

  /** point along edge e (screen space), travelling from node `from`; u in 0..1 */
export function edgePoint(st: EngineState, e: E, from: number, u: number): P {
    const { x: vx, y: vy, k } = st.view;
    const s = st.nodes[e.s];
    const t = st.nodes[e.t];
    if (e.s !== e.t && !e.curve) {
      const ax = s.x * k + vx, ay = s.y * k + vy;
      const bx = t.x * k + vx, by = t.y * k + vy;
      return [ax + (bx - ax) * u, ay + (by - ay) * u];
    }
    const g = edgeGeom(st, e, k, vx, vy);
    const forward = from === e.s;
    const ax = forward ? g.ax : g.bx, ay = forward ? g.ay : g.by;
    const bx = forward ? g.bx : g.ax, by = forward ? g.by : g.ay;
    const m = 1 - u;
    return [m * m * ax + 2 * m * u * g.cx + u * u * bx, m * m * ay + 2 * m * u * g.cy + u * u * by];
  }

  /** control point of a curved edge in either world (k=1) or screen space */
export function ctrl(st: EngineState, e: E, k: number, vx: number, vy: number): P | null {
    const g = edgeGeom(st, e, k, vx, vy);
    return g.curved ? [g.cx, g.cy] : null;
  }

  /** photo (clipped to the disc) > icon; no type initial (clean discs) */
export function drawFace(st: EngineState, n: N, x: number, y: number, r: number) {
    const ctx = st.ctx;
    const lodDense = st.nodes.length > 3000;
    if (lodDense && r < 5) return; // extreme LOD: tiny nodes as plain discs
    if (n.fm && r >= (lodDense ? 11 : 9)) {
      const img = getImage(st, n.fm);
      if (img) {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const rr = r * 0.88;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, x - rr, y - rr, rr * 2, rr * 2);
        ctx.restore();
        return;
      }
    }
    const fg = onColor(n.crgb);
    const icon = n.fi ? iconPath(st, n.fi) : null;
    // Dense graphs keep icons for readable-size nodes only; normal graphs
    // draw every icon (a 7px cutoff left small nodes icon-less at fit zoom).
    const minIconR = lodDense ? 7 : 2.5;
    if (icon && r >= minIconR) {
      const s = Math.max(r * 1.2, 5);
      ctx.save();
      ctx.translate(x - s / 2, y - s / 2);
      ctx.scale(s / 24, s / 24);
      ctx.strokeStyle = fg;
      ctx.lineWidth = r < 7 ? 3 : 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke(icon);
      ctx.restore();
    }
  }
