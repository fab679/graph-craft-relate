/** PNG/SVG export. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { AR, P, arrow, convexHull } from "../geom/geometry";
import { ICONS, THEME, hex, onColor, validHex } from "../style/theme";
import { edgeShown } from "./focus";
import { edgeGeom } from "./edge-geom";
import { edgePoint } from "./render-canvas";

  /** current view as a PNG (resolves null if the canvas is tainted by cross-origin photos) */
export function exportPNG(st: EngineState): Promise<Blob | null> {
    return new Promise((resolve) => {
      try {
        const c = document.createElement("canvas");
        c.width = st.cvCanvas.width;
        c.height = st.cvCanvas.height;
        const x = c.getContext("2d")!;
        x.fillStyle = THEME[st.theme].bg;
        x.fillRect(0, 0, c.width, c.height);
        x.drawImage(st.bgCanvas, 0, 0);
        if (st.mode === "webgl") x.drawImage(st.glCanvas, 0, 0);
        x.drawImage(st.cvCanvas, 0, 0);
        c.toBlob((b) => resolve(b), "image/png");
      } catch {
        resolve(null);
      }
    });
  }

  /** current view as a standalone SVG string (vector; photos and map tiles are left out) */
export function exportSVG(st: EngineState): string {
    const th = THEME[st.theme];
    const { x: vx, y: vy, k } = st.view;
    const esc = (t: string) =>
      t
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    // group colors originate from user input: never let them break out of the attribute
    const safe = (c: string | undefined) => validHex(c ?? "") ?? "#888888";
    const hide = st.focus.hide;
    const out: string[] = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${st.w}" height="${st.h}" viewBox="0 0 ${st.w} ${st.h}" font-family="ui-sans-serif, system-ui, sans-serif" role="img" aria-label="Graph board export">`);
    out.push(`<title>bloom board</title>`);
    out.push(`<rect width="100%" height="100%" fill="${th.bg}"/>`);
    st.groups.forEach((g, gi) => {
      const pts: P[] = st.groupIdx[gi].filter((i) => !hide || hide.has(i)).map((i) => [st.nodes[i].x * k + vx, st.nodes[i].y * k + vy] as P);
      if (!pts.length) return;
      const pad = 14 + (st.nodes[st.groupIdx[gi][0]]?.r ?? 8) * k;
      const hull = convexHull(pts);
      const d = hull.length === 1 ? `M${hull[0][0]},${hull[0][1]}h0` : "M" + hull.map((q) => q.join(",")).join("L") + (hull.length > 2 ? "Z" : "");
      const gc = safe(g.color);
      out.push(`<path d="${d}" fill="${gc}" fill-opacity="0.17" stroke="${gc}" stroke-opacity="0.17" stroke-width="${pad * 2}" stroke-linejoin="round" stroke-linecap="round"/>`);
      const top = hull.reduce((a, q) => (q[1] < a[1] ? q : a), hull[0]);
      out.push(`<text x="${top[0]}" y="${top[1] - pad - 4}" text-anchor="middle" font-size="11" font-weight="600" fill="${gc}">${esc(g.name)}</text>`);
    });
    for (const e of st.edges) {
      if (!edgeShown(st, e)) continue;
      const s = st.nodes[e.s], t = st.nodes[e.t];
      const g = edgeGeom(st, e, k, vx, vy);
      out.push(`<path d="M${g.ax},${g.ay}${g.curved ? `Q${g.cx},${g.cy}` : "L"}${g.bx},${g.by}" fill="none" stroke="${e.fc}" stroke-width="1.2" opacity="0.9"/>`);
      const fx = g.curved ? g.cx : g.ax, fy = g.curved ? g.cy : g.ay;
      if (arrow(g.bx, g.by, fx, fy, g.self ? 2 : t.r * k, 8, 3.6)) out.push(`<polygon points="${AR[0]},${AR[1]} ${AR[2]},${AR[3]} ${AR[4]},${AR[5]}" fill="${e.fc}"/>`);
    }
    // relationship labels, rotated along the edge (same rule as the canvas)
    if (k > 1.0 && st.edges.length < 900) {
      for (const e of st.edges) {
        if (!e.label || !edgeShown(st, e)) continue;
        const s = st.nodes[e.s], t = st.nodes[e.t];
        const ax = s.x * k + vx, ay = s.y * k + vy, bx = t.x * k + vx, by = t.y * k + vy;
        const self = e.s === e.t;
        if (!self && Math.hypot(bx - ax, by - ay) < 70) continue;
        const [mx, my] = edgePoint(st, e, e.s, 0.5);
        let ang = self ? 0 : (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
        if (ang > 90 || ang < -90) ang += 180;
        out.push(`<g transform="translate(${mx},${my}) rotate(${ang})"><text x="0" y="-2" text-anchor="middle" font-size="9.5" font-weight="500" fill="${e.fc}" stroke="${th.halo}" stroke-width="3" paint-order="stroke">${esc(e.label)}</text></g>`);
      }
    }
    st.nodes.forEach((n, i) => {
      if (hide && !hide.has(i)) return;
      const x = n.x * k + vx, y = n.y * k + vy, r = n.r * k;
      out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${n.cc}" stroke="${th.ring}" stroke-width="${Math.max(1, r * 0.14)}"/>`);
      const d = n.fi ? ICONS[n.fi] : undefined;
      if (d && r >= 7) {
        const sc = (r * 1.15) / 24;
        out.push(`<path d="${d}" transform="translate(${x - r * 0.575},${y - r * 0.575}) scale(${sc})" fill="none" stroke="${onColor(n.crgb)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
      }
      if (st.selected === i || st.nodes.length <= 400 || st.selection.has(i)) {
        out.push(`<text x="${x}" y="${y + r + 13}" text-anchor="middle" font-size="11" fill="${th.label}" stroke="${th.bg}" stroke-width="3" paint-order="stroke">${esc(n.label)}</text>`);
        if (n.fcap && (k > 1.1 || st.selected === i || st.selection.has(i))) {
          out.push(`<text x="${x}" y="${y + r + 25}" text-anchor="middle" font-size="10" fill="${th.muted}" stroke="${th.halo}" stroke-width="3" paint-order="stroke">${esc(n.fcap)}</text>`);
        }
      }
    });
    // collapsed group bubbles (name + description), as drawn on the canvas
    for (const g of st.groupLabels) {
      const w = Math.max(34, g.name.length * 6.4 + 14);
      const gc = safe(g.color);
      const ink = onColor(hex(gc));
      out.push(`<g><rect x="${g.x - w / 2}" y="${g.y - 9}" width="${w}" height="18" rx="9" fill="${gc}"/><text x="${g.x}" y="${g.y + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="${ink}">${esc(g.name)}</text>${g.description ? `<text x="${g.x}" y="${g.y + 22}" text-anchor="middle" font-size="10" fill="${th.muted}" stroke="${th.halo}" stroke-width="3" paint-order="stroke">${esc(g.description)}</text>` : ""}</g>`);
    }
    out.push(`</svg>`);
    return out.join("\n");
  }
