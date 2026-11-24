/** Overlay pass: paths, waves, bubbles, labels, tips. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { AR, P, arrow } from "../geom/geometry";
import { E, N, WAVE_STEP, pathColor } from "../model/model";
import { THEME, hex, onColor, validHex } from "../style/theme";
import { merc } from "../geom/geo";
import { drawFace, edgePoint } from "./render-canvas";

export function drawOverlay(st: EngineState, now: number) {
    const ctx = st.ctx;
    const th = THEME[st.theme];
    const { x: vx, y: vy, k } = st.view;
    const ns = st.nodes;
    const fs = st.focus.set;
    const hide = st.focus.hide;
    const visible = (i: number) => !hide || hide.has(i);
    const onScreen = (x: number, y: number, m: number) => x > -m && y > -m && x < st.w + m && y < st.h + m;

    if (st.mode === "webgl") {
      let drawn = 0;
      for (let i = 0; i < ns.length && drawn < 2500; i++) {
        const n = ns[i];
        const r = n.r * k;
        if (r < 7 || !visible(i)) continue;
        const x = n.x * k + vx, y = n.y * k + vy;
        if (!onScreen(x, y, r)) continue;
        ctx.globalAlpha = fs && !fs.has(i) ? th.dim + 0.1 : 1;
        drawFace(st, n, x, y, r);
        drawn++;
      }
      ctx.globalAlpha = 1;
    }

    // algorithm effects on top of nodes
    const o = st.ov;
    if (o) {
      ctx.lineWidth = 2;
      if (o.lvl) {
        for (let i = 0; i < ns.length; i++) {
          const l = o.lvl[i];
          if (l < 0 || !visible(i)) continue;
          const age = now - o.t0 - l * WAVE_STEP;
          if (age < 0) continue;
          const n = ns[i];
          const x = n.x * k + vx, y = n.y * k + vy, r = n.r * k;
          if (!onScreen(x, y, r + 40)) continue;
          ctx.strokeStyle = th.path;
          if (age < 900) {
            ctx.globalAlpha = 1 - age / 900;
            ctx.beginPath();
            ctx.arc(x, y, r + 4 + (age / 900) * 30, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(x, y, r + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (o.source >= 0) badge(st, "S", ns[o.source], th.path);
      }
      o.paths.forEach((pth, pi) => {
        const pn = pth.nodes;
        if (pn.length < 2) return;
        const color = pathColor(th, pi);
        const pts: P[] = [];
        pn.forEach((ni, j) => {
          const n = ns[ni];
          const x = n.x * k + vx, y = n.y * k + vy, r = n.r * k;
          const ph = ((now / 1100 - j * 0.12) % 1 + 1) % 1;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.5;
          if (pi === 0) {
            ctx.globalAlpha = 1 - ph;
            ctx.beginPath();
            ctx.arc(x, y, r + 3 + ph * 16, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = pi === 0 ? 1 : 0.7;
          ctx.beginPath();
          ctx.arc(x, y, r + 3, 0, Math.PI * 2);
          ctx.stroke();
          pts.push([x, y]);
        });
        ctx.globalAlpha = 1;
        // comet travelling along the real (possibly curved) edges
        const segs: { e: E; from: number; len: number }[] = [];
        let total = 0;
        pth.edges.forEach((ei, j) => {
          if (pn[j + 1] === undefined) return;
          const len = Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]) || 1;
          segs.push({ e: st.edges[ei], from: pn[j], len });
          total += len;
        });
        if (total > 0) {
          const speed = 240;
          for (let c = 0; c < 6; c++) {
            const d0 = (((now / 1000) * speed + pi * 70 - c * 14) % (total + 60) + total + 60) % (total + 60);
            if (d0 > total) continue;
            let d = d0;
            for (const sg of segs) {
              if (d <= sg.len) {
                const [px, py] = edgePoint(st, sg.e, sg.from, d / sg.len);
                ctx.globalAlpha = 1 - c / 7;
                ctx.fillStyle = color;
                ctx.shadowColor = color;
                ctx.shadowBlur = 12;
                ctx.beginPath();
                ctx.arc(px, py, 4.5 - c * 0.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
                break;
              }
              d -= sg.len;
            }
          }
          ctx.globalAlpha = 1;
        }
        if (pi === 0) {
          badge(st, "A", ns[pn[0]], "#16a34a");
          badge(st, "B", ns[pn[pn.length - 1]], color);
          if (pn.length <= 30 && k > 0.5 && o.paths.length === 1) {
            ctx.font = "700 9px ui-sans-serif, system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            pn.forEach((ni, j) => {
              const n = ns[ni];
              const x = n.x * k + vx - n.r * k * 0.8, y = n.y * k + vy - n.r * k * 0.8;
              ctx.fillStyle = th.panel;
              ctx.strokeStyle = color;
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(x, y, 7, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = th.label;
              ctx.fillText(String(j + 1), x, y + 0.5);
            });
          }
        }
      });
    }

    // selection set + primary + hover rings
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = th.select;
    ctx.lineWidth = 2;
    let ringCount = 0;
    for (const i of st.selection) {
      if (i === st.selected || !visible(i) || ringCount++ > 3000) continue;
      const n = ns[i];
      const x = n.x * k + vx, y = n.y * k + vy;
      if (!onScreen(x, y, 40)) continue;
      ctx.beginPath();
      ctx.arc(x, y, n.r * k + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (st.hover >= 0 && st.hover !== st.selected && ns[st.hover]) {
      const n = ns[st.hover];
      ctx.beginPath();
      ctx.arc(n.x * k + vx, n.y * k + vy, n.r * k + 4, 0, Math.PI * 2);
      ctx.strokeStyle = th.select;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // focus ring: continuously rotating dotted ring on the selected node
    if (st.selected >= 0 && ns[st.selected] && visible(st.selected)) {
      const n = ns[st.selected];
      const x = n.x * k + vx, y = n.y * k + vy;
      if (onScreen(x, y, n.r * k + 12)) {
        const r = n.r * k + 7;
        ctx.save();
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = n.cc;
        ctx.lineWidth = 2.5;
        ctx.lineCap = "round";
        ctx.setLineDash([0.1, 7]);
        ctx.lineDashOffset = -((now / 1000) * (2 * Math.PI * r) / 3 % 7.1);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // pins
    for (const i of st.pinnedList) {
      const n = ns[i];
      if (!n || !visible(i) || n.r * k < 4) continue;
      const x = n.x * k + vx + n.r * k * 0.75, y = n.y * k + vy - n.r * k * 0.75;
      if (!onScreen(x, y, 10)) continue;
      ctx.fillStyle = th.select;
      ctx.strokeStyle = th.ring;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = th.ring;
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // labels
    const showAll = ns.length <= 400 ? k > 0.45 : k > 1.4;
    ctx.font = "500 11px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    // Greedy label placement: truncate long names and drop a label that
    // would land on one already drawn (selected/hover always win).
    const boxes: [number, number, number, number][] = [];
    const fits = (x0: number, y0: number, x1: number, y1: number) =>
      !boxes.some((b) => !(x1 < b[0] || x0 > b[2] || y1 < b[1] || y0 > b[3]));
    let count = 0;
    for (let i = 0; i < ns.length && count < 600; i++) {
      if (!visible(i)) continue;
      const important = i === st.selected || i === st.hover || st.selection.has(i) || (!!fs && fs.has(i));
      if (!(important || (showAll && !fs))) continue;
      const n = ns[i];
      const x = n.x * k + vx, y = n.y * k + vy;
      if (!onScreen(x, y, 60)) continue;
      const ly = y + n.r * k + 13;
      const label = n.label.length > 24 ? `${n.label.slice(0, 23)}…` : n.label;
      const w = Math.min(ctx.measureText(label).width, 160);
      const bx0 = x - w / 2, bx1 = x + w / 2, by0 = ly - 10, by1 = ly + 2;
      if (!important && !fits(bx0, by0, bx1, by1)) continue;
      boxes.push([bx0, by0, bx1, by1]);
      ctx.strokeStyle = th.halo;
      ctx.strokeText(label, x, ly);
      ctx.fillStyle = th.label;
      ctx.fillText(label, x, ly);
      if (n.fcap && (k > 1.1 || important)) {
        ctx.save();
        ctx.font = "400 10px ui-sans-serif, system-ui, sans-serif";
        const cw = Math.min(ctx.measureText(n.fcap).width, 140);
        if (important || fits(x - cw / 2, ly + 2, x + cw / 2, ly + 14)) {
          boxes.push([x - cw / 2, ly + 2, x + cw / 2, ly + 14]);
          ctx.strokeStyle = th.halo;
          ctx.strokeText(n.fcap, x, ly + 12);
          ctx.fillStyle = th.muted;
          ctx.fillText(n.fcap, x, ly + 12);
        }
        ctx.restore();
      }
      count++;
    }

    // group names
    ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
    for (const g of st.groupLabels) {
      const tw = ctx.measureText(g.name).width + 14;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.roundRect(g.x - tw / 2, g.y - 9, tw, 18, 9);
      ctx.fill();
      ctx.fillStyle = onColor(hex(validHex(g.color) ?? "#888888"));
      ctx.fillText(g.name, g.x, g.y + 4);
      if (g.description) {
        ctx.save();
        ctx.font = "400 10px ui-sans-serif, system-ui, sans-serif";
        ctx.strokeStyle = th.halo;
        ctx.strokeText(g.description, g.x, g.y + 22);
        ctx.fillStyle = th.muted;
        ctx.fillText(g.description, g.x, g.y + 22);
        ctx.restore();
      }
    }

    // interaction shapes
    if (st.lasso && st.lasso.length > 1) {
      ctx.beginPath();
      st.lasso.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.fillStyle = th.select;
      ctx.globalAlpha = 0.12;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = th.select;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (st.box) {
      const b = st.box;
      ctx.fillStyle = th.select;
      ctx.globalAlpha = 0.12;
      ctx.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.globalAlpha = 1;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = th.select;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.setLineDash([]);
    }
    if (st.link) {
      const s = ns[st.link.src];
      const sx = s.x * k + vx, sy = s.y * k + vy;
      let tx = st.link.x, ty = st.link.y;
      if (st.link.target >= 0) {
        const t = ns[st.link.target];
        tx = t.x * k + vx;
        ty = t.y * k + vy;
        ctx.strokeStyle = th.select;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tx, ty, t.r * k + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = th.select;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);
      const rt = st.link.target >= 0 ? ns[st.link.target].r * k + 5 : 0;
      if (arrow(tx, ty, sx, sy, rt, 11, 5)) {
        ctx.fillStyle = th.select;
        ctx.beginPath();
        ctx.moveTo(AR[0], AR[1]);
        ctx.lineTo(AR[2], AR[3]);
        ctx.lineTo(AR[4], AR[5]);
        ctx.closePath();
        ctx.fill();
      }
    }

    // notes: a small chat badge on every noted node, and a speech bubble on the focused one
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i];
      if (!n.nc || !visible(i) || n.r * k < 5) continue;
      const x = n.x * k + vx + n.r * k * 0.8, y = n.y * k + vy + n.r * k * 0.8;
      if (!onScreen(x, y, 12)) continue;
      ctx.fillStyle = th.select;
      ctx.strokeStyle = th.ring;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x - 6, y - 5, 12, 9, 3);
      ctx.moveTo(x - 2, y + 4);
      ctx.lineTo(x - 4, y + 8);
      ctx.lineTo(x + 2, y + 4);
      ctx.fill();
      ctx.stroke();
    }
    for (const i of [st.hover, st.selected]) {
      const n = i >= 0 ? ns[i] : undefined;
      if (!n?.nl || !visible(i)) continue;
      bubble(st, n, i === st.selected);
    }
    if (st.geo && st.basemap && st.layoutKind === "geo") {
      ctx.font = "400 10px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = th.muted;
      ctx.fillText(st.theme === "dark" ? "Tiles © Esri, HERE, Garmin et al." : "© OpenStreetMap contributors", st.w - 10, st.h - 8);
    }

    // radius-search circles (geo layout only: they need the map projection)
    const gc = st.ov?.geoCircles;
    if (gc?.length && st.geo && st.layoutKind === "geo") {
      const g = st.geo;
      ctx.save();
      ctx.strokeStyle = th.path;
      ctx.fillStyle = th.path;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (const c of gc) {
        const [u, v] = merc(c.lat, c.lon);
        const sx = (u - g.cu) * g.scale * k + vx;
        const sy = (v - g.cv) * g.scale * k + vy;
        // longitude degrees per km shrink toward the poles; latitude degrees do not
        const dLon = c.km / (111.32 * Math.max(0.2, Math.cos((c.lat * Math.PI) / 180)));
        const dLat = c.km / 110.95;
        const rx = (merc(c.lat, c.lon + dLon)[0] - u) * g.scale * k;
        const ry = Math.abs(merc(c.lat + dLat, c.lon)[1] - v) * g.scale * k;
        if (!(rx > 0) || !(ry > 0)) continue;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.08;
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.fillText(`${c.km} km`, sx, sy - ry - 6);
      }
      ctx.restore();
    }

    // tooltip for hovered edge / node
    if (!st.dragging && !st.link) {
      if (st.hoverEdge >= 0 && st.edges[st.hoverEdge]) {
        const e = st.edges[st.hoverEdge];
        tip(st, e.label || "relationship", `${ns[e.s].label} → ${ns[e.t].label}`, e.props, e.fc);
      } else if (st.hover >= 0 && ns[st.hover]?.properties && Object.keys(ns[st.hover].properties!).length) {
        const n = ns[st.hover];
        tip(st, n.label, n.type, n.properties, n.cc);
      }
    }
  }

  /** chat-style speech bubble above a node showing its latest note */
export function bubble(st: EngineState, n: N, strong: boolean) {
    const ctx = st.ctx;
    const th = THEME[st.theme];
    const { x: vx, y: vy, k } = st.view;
    const x = n.x * k + vx;
    const top = n.y * k + vy - n.r * k - 12;
    ctx.save();
    ctx.font = "400 12px ui-sans-serif, system-ui, sans-serif";
    const words = (n.nl ?? "").split(/\s+/);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (ctx.measureText(t).width > 190 && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    const shown = lines.slice(0, 3);
    if (lines.length > 3) shown[2] = shown[2].replace(/\s*\S*$/, "") + "…";
    const w = Math.min(214, Math.max(...shown.map((l) => ctx.measureText(l).width)) + 22);
    const h = shown.length * 16 + 16 + ((n.nc ?? 0) > 1 ? 14 : 0);
    const bx = Math.max(8, Math.min(st.w - w - 8, x - w / 2));
    const by = top - h - 8;
    ctx.globalAlpha = strong ? 1 : 0.92;
    ctx.fillStyle = th.panel;
    ctx.strokeStyle = th.select;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = "rgba(0,0,0,0.18)";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, 12);
    ctx.moveTo(x - 6, by + h);
    ctx.lineTo(x, top);
    ctx.lineTo(x + 6, by + h);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();
    ctx.fillStyle = th.label;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    shown.forEach((l, j) => ctx.fillText(l, bx + 11, by + 8 + j * 16));
    if ((n.nc ?? 0) > 1) {
      ctx.fillStyle = th.muted;
      ctx.font = "400 10px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(`${n.nc} notes`, bx + 11, by + 8 + shown.length * 16 + 1);
    }
    ctx.restore();
  }

export function badge(st: EngineState, text: string, n: N, color: string) {
    const ctx = st.ctx;
    const th = THEME[st.theme];
    const { x: vx, y: vy, k } = st.view;
    const x = n.x * k + vx + n.r * k * 0.85;
    const y = n.y * k + vy + n.r * k * 0.85;
    ctx.fillStyle = color;
    ctx.strokeStyle = th.ring;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "700 10px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
  }

export function tip(st: EngineState, title: string, sub: string, props: Record<string, string> | undefined, color: string) {
    const ctx = st.ctx;
    const th = THEME[st.theme];
    const margin = 8;
    // Keep the bubble inside the canvas: cap its width to the viewport and
    // trim long property values with an ellipsis before drawing.
    const maxW = Math.min(420, Math.max(160, st.w - margin * 2));
    const maxTextW = Math.max(120, maxW - 24);
    const rows = Object.entries(props ?? {}).slice(0, Math.max(1, Math.min(7, Math.floor((st.h - 40 - margin * 2) / 15))));
    const fit = (text: string, font: string) => {
      ctx.font = font;
      if (ctx.measureText(text).width <= maxTextW) return text;
      let lo = 0, hi = text.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (ctx.measureText(text.slice(0, mid) + "…").width <= maxTextW) lo = mid; else hi = mid - 1;
      }
      return text.slice(0, lo) + "…";
    };
    const titleText = fit(title, "600 12px ui-sans-serif, system-ui, sans-serif");
    const subText = fit(sub, "400 11px ui-sans-serif, system-ui, sans-serif");
    const rowText = rows.map(([a, b]) => fit(`${a}: ${b}`, "400 11px ui-sans-serif, system-ui, sans-serif"));
    ctx.save();
    ctx.font = "400 11px ui-sans-serif, system-ui, sans-serif";
    let wMax = ctx.measureText(subText).width;
    ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
    wMax = Math.max(wMax, ctx.measureText(titleText).width);
    ctx.font = "400 11px ui-sans-serif, system-ui, sans-serif";
    for (const t of rowText) wMax = Math.max(wMax, ctx.measureText(t).width);
    const w = Math.min(wMax + 24, maxW);
    const h = 40 + rowText.length * 15;
    let x = st.mouse.x + 16;
    let y = st.mouse.y + 16;
    if (x + w > st.w - margin) x = st.mouse.x - w - 12;
    if (y + h > st.h - margin) y = st.mouse.y - h - 12;
    x = Math.max(margin, Math.min(x, st.w - w - margin));
    y = Math.max(margin, Math.min(y, st.h - h - margin));
    ctx.fillStyle = th.panel;
    ctx.strokeStyle = th.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(x, y + 8, 3, h - 16);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = th.label;
    ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(titleText, x + 12, y + 8);
    ctx.fillStyle = th.muted;
    ctx.font = "400 11px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(subText, x + 12, y + 24);
    rowText.forEach((t, j) => {
      ctx.fillStyle = th.label;
      ctx.fillText(t, x + 12, y + 42 + j * 15);
    });
    ctx.restore();
  }
