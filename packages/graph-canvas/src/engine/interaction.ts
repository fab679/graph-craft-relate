/** Pointer input: tools, picking, selection, drag. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { P, distSeg, pointInPoly } from "../geom/geometry";
import { fit, focusNode } from "./camera";
import { edgeShown } from "./focus";
import { mapSpot, simDriven } from "./layouts";
import { heat, invalidate } from "./render";
import { edgePoint } from "./render-canvas";

export function bind(st: EngineState) {
    const c = st.cvCanvas;
    type Mode = "none" | "pan" | "node" | "lasso" | "box" | "link" | "pinch";
    let mode: Mode = "none";
    let moved = false;
    let down = -1;
    let lx = 0, ly = 0;
    let drag: number[] = [];
    let shift = false;
    const pts = new Map<number, [number, number]>();
    let pinchDist = 0, pinchMx = 0, pinchMy = 0;
    const pos = (e: MouseEvent) => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const world = (x: number, y: number) => [(x - st.view.x) / st.view.k, (y - st.view.y) / st.view.k] as const;

    c.addEventListener("pointerdown", (e) => {
      if (e.button === 2) return; // right button is reserved for the context menu
      const [x, y] = pos(e);
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [x, y]);
      if (pts.size === 2) {
        // second finger: switch to pinch, discarding any partial gesture
        const [[ax, ay], [bx, by]] = [...pts.values()];
        pinchDist = Math.hypot(ax - bx, ay - by) || 1;
        pinchMx = (ax + bx) / 2; pinchMy = (ay + by) / 2;
        st.box = null; st.lasso = null; st.link = null;
        mode = "pinch"; moved = true;
        return;
      }
      lx = x; ly = y; moved = false; shift = e.shiftKey;
      down = pick(st, x, y);
      st.autoFit = false;
      if (st.tool === "select") {
        mode = st.shape === "lasso" ? "lasso" : "box";
        if (mode === "lasso") st.lasso = [[x, y]];
        else st.box = { x0: x, y0: y, x1: x, y1: y };
        return;
      }
      if (st.tool === "connect" && down >= 0) {
        mode = "link";
        st.link = { src: down, x, y, target: -1 };
        st.dragging = true;
        return;
      }
      if (down >= 0) {
        mode = "node";
        drag = st.selection.has(down) && st.selection.size > 1 ? [...st.selection] : [down];
        for (const i of drag) st.nodes[i].fixed = true;
        st.dragging = true;
        return;
      }
      mode = "pan";
    });

    c.addEventListener("pointermove", (e) => {
      const [x, y] = pos(e);
      st.mouse.x = x;
      st.mouse.y = y;
      if (pts.has(e.pointerId)) pts.set(e.pointerId, [x, y]);
      if (mode === "pinch" && pts.size >= 2) {
        const [[ax, ay], [bx, by]] = [...pts.values()];
        const dist = Math.hypot(ax - bx, ay - by) || 1;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        // zoom around the midpoint, then follow its drift
        const ratio = dist / pinchDist;
        const k2 = Math.min(8, Math.max(0.05, st.view.k * ratio));
        const wx = (pinchMx - st.view.x) / st.view.k, wy = (pinchMy - st.view.y) / st.view.k;
        st.view.k = k2;
        st.view.x = pinchMx - wx * k2 + (mx - pinchMx);
        st.view.y = pinchMy - wy * k2 + (my - pinchMy);
        st.autoFit = false;
        pinchDist = dist; pinchMx = mx; pinchMy = my;
        invalidate(st);
        return;
      }
      if (mode === "none") {
        const h = pick(st, x, y);
        const he = h < 0 ? pickEdge(st, x, y) : -1;
        if (h !== st.hover || he !== st.hoverEdge) {
          st.hover = h;
          st.hoverEdge = he;
          updateCursor(st);
          invalidate(st);
        } else if (h >= 0 || he >= 0) invalidate(st);
        return;
      }
      if (Math.abs(x - lx) + Math.abs(y - ly) > 2) moved = true;
      if (mode === "pan") {
        st.view.x += x - lx;
        st.view.y += y - ly;
      } else if (mode === "node" && moved) {
        const [wx, wy] = world(x, y);
        const p = st.nodes[down];
        const dx = wx - p.x, dy = wy - p.y;
        for (const i of drag) {
          const n = st.nodes[i];
          n.x += dx; n.y += dy; n.tx = n.x; n.ty = n.y;
        }
        if (simDriven(st, st.layoutKind)) heat(st, 0.35);
        if (st.worker) for (const i of drag) st.worker.postMessage({ t: "fix", i, on: true, x: st.nodes[i].x, y: st.nodes[i].y });
      } else if (mode === "lasso" && st.lasso) {
        const last = st.lasso[st.lasso.length - 1];
        if (Math.hypot(x - last[0], y - last[1]) > 3) st.lasso.push([x, y]);
      } else if (mode === "box" && st.box) {
        st.box.x1 = x;
        st.box.y1 = y;
      } else if (mode === "link" && st.link) {
        st.link.x = x;
        st.link.y = y;
        const t = pick(st, x, y);
        st.link.target = t >= 0 && t !== st.link.src ? t : -1;
      }
      lx = x; ly = y;
      invalidate(st);
    });

    const end = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (e.button === 2) {
        mode = "none";
        st.dragging = false;
        return;
      }
      if (mode === "pinch") {
        // back to single-pointer: re-anchor so nothing jumps
        const rest = [...pts.values()][0];
        if (rest) { lx = rest[0]; ly = rest[1]; }
        mode = pts.size ? "pan" : "none";
        st.dragging = false;
        return;
      }
      const [x, y] = pos(e);
      const k = st.view.k;
      if (mode === "node") {
        for (const i of drag) {
          const n = st.nodes[i];
          // geo.rs: anchors live on their map spot (pinned ones keep the user's spot)
          const anchor = st.layoutKind === "geo" && st.geo !== null && st.geoLocated.has(n.id);
          if (anchor) {
            if (!n.pinned) {
              const spot = mapSpot(st, n);
              if (spot) {
                n.x = n.tx = spot[0];
                n.y = n.ty = spot[1];
              }
            }
            n.fixed = true;
          } else {
            n.fixed = false;
          }
          if (st.worker) st.worker.postMessage({ t: "fix", i, on: n.pinned || n.fixed, x: n.x, y: n.y });
        }
        if (!moved) {
          if (e.ctrlKey || e.metaKey) {
            // ctrl/cmd-click picks the node as a path end; selection is untouched
            st.cb.onCtrlSelect?.(st.nodes[down].id);
          } else if (shift) {
            const s = new Set(st.selection);
            if (s.has(down)) s.delete(down);
            else s.add(down);
            setEdgeSel(st, -1, true);
            setSel(st, s.has(down) ? down : -1, s, true);
          } else {
            setEdgeSel(st, -1, true);
            setSel(st, down, new Set([down]), true);
          }
        }
      } else if (mode === "link" && st.link) {
        const { src, target } = st.link;
        st.link = null;
        if (target >= 0) st.cb.onConnect?.(st.nodes[src].id, st.nodes[target].id);
        else if (!moved) setSel(st, src, new Set([src]), true);
      } else if (mode === "lasso" || mode === "box") {
        if (moved) {
          const hit = new Set<number>(shift ? st.selection : []);
          const poly = st.lasso;
          const b = st.box;
          const hide = st.focus.hide;
          st.nodes.forEach((n, i) => {
            if (hide && !hide.has(i)) return;
            const sx = n.x * k + st.view.x, sy = n.y * k + st.view.y;
            const inside = b
              ? sx >= Math.min(b.x0, b.x1) && sx <= Math.max(b.x0, b.x1) && sy >= Math.min(b.y0, b.y1) && sy <= Math.max(b.y0, b.y1)
              : !!poly && poly.length > 2 && pointInPoly(sx, sy, poly);
            if (inside) hit.add(i);
          });
          setEdgeSel(st, -1, true);
          setSel(st, hit.size === 1 ? [...hit][0] : -1, hit, true);
        } else {
          const h = pick(st, x, y);
          if ((e.ctrlKey || e.metaKey) && h >= 0) {
            st.cb.onCtrlSelect?.(st.nodes[h].id);
          } else {
            setEdgeSel(st, -1, true);
            setSel(st, h, h >= 0 ? new Set([h]) : new Set(), true);
          }
        }
        st.lasso = st.box = null;
      } else if (mode === "pan" && !moved) {
        if (st.tool === "add") {
          const [wx, wy] = world(x, y);
          st.cb.onAddNode?.({ x: wx, y: wy });
        } else {
          const ei = pickEdge(st, x, y);
          if (ei >= 0) {
            setSel(st, -1, new Set(), true);
            setEdgeSel(st, ei, true);
          } else {
            setEdgeSel(st, -1, true);
            setSel(st, -1, new Set(), true);
          }
        }
      }
      mode = "none";
      st.dragging = false;
      invalidate(st);
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    c.addEventListener("pointerleave", () => {
      if (mode === "none" && (st.hover !== -1 || st.hoverEdge !== -1)) {
        st.hover = st.hoverEdge = -1;
        invalidate(st);
      }
    });

    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const [x, y] = pos(e);
        const nk = Math.min(st.geo ? 400 : 12, Math.max(0.02, st.view.k * Math.exp(-e.deltaY * 0.0015)));
        const f = nk / st.view.k;
        st.view.x = x - (x - st.view.x) * f;
        st.view.y = y - (y - st.view.y) * f;
        st.view.k = nk;
        st.autoFit = false;
        invalidate(st);
      },
      { passive: false },
    );

    // double-click: open details for a node or edge, or fit the view.
    // (pinning moved to the right-click menu and the Enter key.)
    c.addEventListener("dblclick", (e) => {
      const [x, y] = pos(e);
      const h = pick(st, x, y);
      if (h >= 0) {
        const n = st.nodes[h];
        st.cb.onOpenDetails?.("node", n.id);
        return;
      }
      const ei = pickEdge(st, x, y);
      if (ei >= 0) {
        st.cb.onOpenDetails?.("edge", st.edges[ei].id);
        return;
      }
      fit(st);
    });
    // right-click: context menu for the node / edge under the cursor, else the canvas
    c.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const [x, y] = pos(e);
      const h = pick(st, x, y);
      const ei = h < 0 ? pickEdge(st, x, y) : -1;
      const n = h >= 0 ? st.nodes[h] : null;
      st.cb.onContextMenu?.({
        x: e.clientX - r.left,
        y: e.clientY - r.top,
        world: { x: (x - st.view.x) / st.view.k, y: (y - st.view.y) / st.view.k },
        node: n ? { id: n.id, label: n.label, type: n.type } : null,
        edgeId: ei >= 0 ? st.edges[ei].id : null,
      });
    });
    // keyboard: arrows hop between connected nodes, Enter pins, +/- zoom, 0 fits
    c.tabIndex = 0;
    c.setAttribute("role", "application");
    c.setAttribute("aria-label", "Graph canvas. Arrow keys move between connected nodes. Enter pins or unpins. Plus and minus zoom. Zero fits the view.");
    c.addEventListener("keydown", (e) => {
      // Leave Super/Win, Ctrl, Alt and Cmd combinations to the OS/window
      // manager; Omarchy uses Super+Arrows and Super+0/±.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const dirs: Record<string, P> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (dirs[e.key]) {
        e.preventDefault();
        const d = dirs[e.key];
        if (st.selected < 0) {
          // start from the node nearest the middle of the view
          const cx = (st.w / 2 - st.view.x) / st.view.k, cy = (st.h / 2 - st.view.y) / st.view.k;
          let best = -1, bd = Infinity;
          st.nodes.forEach((n, i) => {
            const q = (n.x - cx) ** 2 + (n.y - cy) ** 2;
            if (q < bd) [bd, best] = [q, i];
          });
          if (best >= 0) setSel(st, best, new Set([best]), true);
          return;
        }
        const s = st.nodes[st.selected];
        let best = -1, bs = -Infinity;
        for (const j of st.adj[st.selected]) {
          const t = st.nodes[j];
          const dx = t.x - s.x, dy = t.y - s.y, len = Math.hypot(dx, dy) || 1;
          const score = (dx * d[0] + dy * d[1]) / len - len / 4000;
          if (score > bs) [bs, best] = [score, j];
        }
        if (best >= 0 && bs > 0.2) {
          setEdgeSel(st, -1, true);
          setSel(st, best, new Set([best]), true);
          focusNode(st, st.nodes[best].id, st.view.k);
        }
      } else if (e.key === "Enter" && st.selected >= 0) {
        st.cb.onTogglePin?.(st.nodes[st.selected].id);
      } else if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "0") {
        e.preventDefault();
        if (e.key === "0") return fit(st);
        const f = e.key === "-" ? 1 / 1.25 : 1.25;
        const nk = Math.min(st.geo ? 400 : 12, Math.max(0.02, st.view.k * f));
        const r = nk / st.view.k;
        st.view.x = st.w / 2 - (st.w / 2 - st.view.x) * r;
        st.view.y = st.h / 2 - (st.h / 2 - st.view.y) * r;
        st.view.k = nk;
        st.autoFit = false;
        invalidate(st);
      }
    });
    updateCursor(st);
  }

  /* --------------------------------------------------------- interaction */

export function pick(st: EngineState, px: number, py: number): number {
    const { x: vx, y: vy, k } = st.view;
    const hide = st.focus.hide;
    for (let i = st.nodes.length - 1; i >= 0; i--) {
      if (hide && !hide.has(i)) continue;
      const n = st.nodes[i];
      const r = Math.max(4, n.r * k) + 3;
      const dx = n.x * k + vx - px, dy = n.y * k + vy - py;
      if (dx * dx + dy * dy <= r * r) return i;
    }
    return -1;
  }

export function pickEdge(st: EngineState, px: number, py: number): number {
    const { x: vx, y: vy, k } = st.view;
    let best = -1;
    let bd = 6;
    st.edges.forEach((e, i) => {
      if (!edgeShown(st, e)) return;
      const s = st.nodes[e.s], t = st.nodes[e.t];
      const ax = s.x * k + vx, ay = s.y * k + vy, bx = t.x * k + vx, by = t.y * k + vy;
      if (Math.min(ax, bx) - 8 > px || Math.max(ax, bx) + 8 < px || Math.min(ay, by) - 8 > py || Math.max(ay, by) + 8 < py) {
        if (!e.curve && e.s !== e.t) return;
      }
      let d: number;
      if (!e.curve && e.s !== e.t) d = distSeg(px, py, ax, ay, bx, by);
      else {
        d = Infinity;
        let [qx, qy] = [ax, ay];
        for (let j = 1; j <= 12; j++) {
          const [nx, ny] = edgePoint(st, e, e.s, j / 12);
          d = Math.min(d, distSeg(px, py, qx, qy, nx, ny));
          qx = nx;
          qy = ny;
        }
      }
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

export function setSel(st: EngineState, primary: number, set: Set<number>, emit: boolean) {
    st.selected = primary;
    st.selection = set;
    st.selectedId = primary >= 0 ? st.nodes[primary].id : null;
    st.selectionIds = new Set([...set].map((i) => st.nodes[i].id));
    if (emit) {
      const n = primary >= 0 ? st.nodes[primary] : null;
      st.cb.onSelect?.(n ? { id: n.id, label: n.label, type: n.type } : null);
      st.cb.onSelection?.([...st.selectionIds]);
    }
    invalidate(st);
  }
export function setEdgeSel(st: EngineState, i: number, emit: boolean) {
    if (i === st.selectedEdge && emit) return;
    st.selectedEdge = i;
    st.selectedEdgeId = i >= 0 ? st.edges[i].id : null;
    if (emit) st.cb.onSelectEdge?.(st.selectedEdgeId);
    invalidate(st);
  }

export function updateCursor(st: EngineState) {
    const c = st.cvCanvas;
    if (st.tool === "select") c.style.cursor = "crosshair";
    else if (st.tool === "add") c.style.cursor = "copy";
    else if (st.tool === "connect") c.style.cursor = st.hover >= 0 ? "alias" : "crosshair";
    else c.style.cursor = st.hover >= 0 || st.hoverEdge >= 0 ? "pointer" : "grab";
  }

export function selectNode(st: EngineState, id: string | null) {
    const i = id === null ? -1 : st.nodes.findIndex((n) => n.id === id);
    setEdgeSel(st, -1, true);
    setSel(st, i, i >= 0 ? new Set([i]) : new Set(), true);
  }
export function selectEdge(st: EngineState, id: string | null) {
    const i = id === null ? -1 : st.edgeIndex.get(id) ?? -1;
    setSel(st, -1, new Set(), true);
    setEdgeSel(st, i, true);
  }
  /** programmatic multi-selection (does not call onSelection) */
export function setSelection(st: EngineState, ids: string[]) {
    const idx = new Map(st.nodes.map((n, i) => [n.id, i]));
    const set = new Set(ids.map((id) => idx.get(id)).filter((v): v is number => v !== undefined));
    setSel(st, st.selected >= 0 && set.has(st.selected) ? st.selected : -1, set, false);
  }
