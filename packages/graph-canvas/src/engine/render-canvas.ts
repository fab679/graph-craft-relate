/** Canvas2D renderer: edges, nodes, faces. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { AR, P, arrow } from "../geom/geometry";
import { E, N } from "../model/model";
import { THEME, onColor } from "../style/theme";
import { getImage, iconPath } from "./assets";
import { edgeShown, isHot } from "./focus";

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
            const sx = s.x * k + vx, sy = s.y * k + vy, tx = t.x * k + vx, ty = t.y * k + vy;
            if (Math.hypot(tx - sx, ty - sy) < t.r * k + s.r * k + 9) continue;
            const c = ctrl(st, e, k, vx, vy);
            if (!arrow(tx, ty, c ? c[0] : sx, c ? c[1] : sy, t.r * k, 8, 3.6)) continue;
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
        const ax = s.x * k + vx, ay = s.y * k + vy, bx = t.x * k + vx, by = t.y * k + vy;
        if (Math.hypot(bx - ax, by - ay) < (lodDense ? 90 : 70)) continue;
        const [mx, my] = edgePoint(st, e, e.s, 0.5);
        let ang = Math.atan2(by - ay, bx - ax);
        if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
        ctx.save();
        ctx.translate(mx, my);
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
    ctx.moveTo(s.x * k + vx, s.y * k + vy);
    const c = ctrl(st, e, k, vx, vy);
    if (c) ctx.quadraticCurveTo(c[0], c[1], t.x * k + vx, t.y * k + vy);
    else ctx.lineTo(t.x * k + vx, t.y * k + vy);
  }

  /** point along edge e (screen space), travelling from node `from`; u in 0..1 */
export function edgePoint(st: EngineState, e: E, from: number, u: number): P {
    const { x: vx, y: vy, k } = st.view;
    const a = st.nodes[from === e.s ? e.s : e.t];
    const b = st.nodes[from === e.s ? e.t : e.s];
    const ax = a.x * k + vx, ay = a.y * k + vy, bx = b.x * k + vx, by = b.y * k + vy;
    const c = ctrl(st, e, k, vx, vy);
    if (!c) return [ax + (bx - ax) * u, ay + (by - ay) * u];
    const m = 1 - u;
    return [m * m * ax + 2 * m * u * c[0] + u * u * bx, m * m * ay + 2 * m * u * c[1] + u * u * by];
  }

  /** control point of a curved edge in either world (k=1) or screen space */
export function ctrl(st: EngineState, e: E, k: number, vx: number, vy: number): P | null {
    if (!e.curve && e.s !== e.t) return null;
    const s = st.nodes[e.s];
    const t = st.nodes[e.t];
    const ax = s.x * k + vx, ay = s.y * k + vy, bx = t.x * k + vx, by = t.y * k + vy;
    if (e.s === e.t) {
      // self-loop: arc above the node; the curve sign picks a side so parallel loops fan out
      const m = (Math.abs(e.curve) || 34) * k;
      return [ax + (e.curve < 0 ? -m * 0.45 : m * 0.45), ay - m * 2];
    }
    const d = Math.hypot(bx - ax, by - ay) || 1;
    return [(ax + bx) / 2 - ((by - ay) / d) * e.curve * 2 * k, (ay + by) / 2 + ((bx - ax) / d) * e.curve * 2 * k];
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
