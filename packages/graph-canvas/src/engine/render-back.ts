/** Background layer: group bubbles, path/wave glow, edge glow. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { P, convexHull } from "../geom/geometry";
import { WAVE_STEP, pathColor } from "../model/model";
import { THEME } from "../style/theme";
import { drawTiles } from "./assets";
import { edgeShown } from "./focus";
import { trace } from "./render-canvas";

export function drawBack(st: EngineState, now: number) {
    const ctx = st.bg;
    const th = THEME[st.theme];
    const { x: vx, y: vy, k } = st.view;
    st.groupLabels = [];
    if (st.geo && st.basemap && st.layoutKind === "geo") drawTiles(st, ctx);

    // group bubbles: soft fill plus a crisp ring, each composed off-screen so overlaps blend cleanly
    st.groups.forEach((g, gi) => {
      const hide = st.focus.hide;
      const pts: P[] = [];
      let rsum = 0;
      for (const i of st.groupIdx[gi]) {
        if (hide && !hide.has(i)) continue;
        const n = st.nodes[i];
        pts.push([n.x * k + vx, n.y * k + vy]);
        rsum += n.r * k;
      }
      if (!pts.length) return;
      const pad = 14 + rsum / pts.length;
      const hull = convexHull(pts);
      const off = st.off;
      const shape = (extra: number) => {
        off.beginPath();
        if (hull.length === 1) off.arc(hull[0][0], hull[0][1], pad + extra, 0, Math.PI * 2);
        else {
          hull.forEach((p, j) => (j ? off.lineTo(p[0], p[1]) : off.moveTo(p[0], p[1])));
          if (hull.length > 2) off.closePath();
        }
        off.lineJoin = "round";
        off.lineCap = "round";
        off.lineWidth = (pad + extra) * 2;
        off.fillStyle = off.strokeStyle = g.color;
        if (hull.length > 1) {
          if (hull.length > 2) off.fill();
          off.stroke();
        } else off.fill();
      };
      off.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
      // ring
      off.clearRect(0, 0, st.w, st.h);
      shape(2);
      off.globalCompositeOperation = "destination-out";
      shape(0);
      off.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.9;
      ctx.drawImage(st.offCanvas, 0, 0, st.w, st.h);
      // body
      off.clearRect(0, 0, st.w, st.h);
      shape(0);
      ctx.globalAlpha = 0.17;
      ctx.drawImage(st.offCanvas, 0, 0, st.w, st.h);
      ctx.globalAlpha = 1;
      let top = hull[0];
      for (const p of hull) if (p[1] < top[1]) top = p;
      const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length;
      st.groupLabels.push({ x: cx, y: top[1] - pad - 8, name: g.name, color: g.color, description: g.description ?? "" });
    });

    // selected / hovered edge glow
    for (const [ei, a, w] of [[st.hoverEdge, 0.25, 7], [st.selectedEdge, 0.55, 8]] as const) {
      if (ei < 0 || !st.edges[ei]) continue;
      ctx.beginPath();
      trace(st, ctx, st.edges[ei]);
      ctx.strokeStyle = th.select;
      ctx.globalAlpha = a;
      ctx.lineWidth = w;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // algorithm effects under the edges: glow + marching dashes
    const o = st.ov;
    if (!o) return;
    ctx.lineCap = "round";
    if (o.lvl) {
      const reached = Math.floor((now - o.t0) / WAVE_STEP);
      ctx.strokeStyle = th.path;
      ctx.lineWidth = 4;
      for (let ei = 0; ei < st.edges.length; ei++) {
        const e = st.edges[ei];
        const la = o.lvl[e.s];
        const lb = o.lvl[e.t];
        if (la < 0 || lb < 0 || Math.abs(la - lb) !== 1) continue;
        const l = Math.max(la, lb);
        if (l > reached || !edgeShown(st, e)) continue;
        const age = Math.min(1, (now - o.t0 - l * WAVE_STEP) / 400);
        ctx.globalAlpha = 0.35 * age;
        ctx.beginPath();
        trace(st, ctx, e);
        ctx.stroke();
      }
    }
    o.paths.forEach((pth, pi) => {
      if (!pth.edges.length) return;
      ctx.beginPath();
      for (const ei of pth.edges) trace(st, ctx, st.edges[ei]);
      ctx.strokeStyle = pathColor(th, pi);
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 12;
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([11, 9]);
      ctx.lineDashOffset = -now / 38;
      ctx.stroke();
      ctx.setLineDash([]);
    });
    ctx.globalAlpha = 1;
  }
