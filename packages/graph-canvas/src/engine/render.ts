/** Frame loop: invalidation, animation stepping, mode dispatch. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { WAVE_STEP } from "../model/model";
import { RenderMode } from "../model/types";
import { fitTarget } from "./camera";
import { computeFocus } from "./focus";
import { simDriven, stepStatic } from "./layouts";
import { drawBack } from "./render-back";
import { drawCanvas } from "./render-canvas";
import { drawGL, initGL } from "./render-gl";
import { drawOverlay } from "./render-overlay";

  /* ------------------------------------------------------------- render */

export function render(st: EngineState, now: number) {
    const { dpr } = st;
    st.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    st.ctx.clearRect(0, 0, st.w, st.h);
    st.bg.setTransform(dpr, 0, 0, dpr, 0, 0);
    st.bg.clearRect(0, 0, st.w, st.h);
    st.focus = computeFocus(st);
    drawBack(st, now);
    if (st.mode === "webgl" && st.gl) drawGL(st);
    else drawCanvas(st);
    drawOverlay(st, now);
  }

export function step(st: EngineState) {
    const sim = st.sim;
    const ns = st.nodes;
    if (sim.n !== ns.length) return;
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i];
      const hold = n.fixed || n.pinned;
      sim.fixed[i] = hold ? 1 : 0;
      if (hold) {
        sim.x[i] = n.x;
        sim.y[i] = n.y;
      }
    }
    sim.alpha = st.alpha;
    sim.tick();
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i];
      if (n.fixed || n.pinned) continue;
      n.x = n.tx = sim.x[i];
      n.y = n.ty = sim.y[i];
    }
    st.alpha = sim.alpha;
  }

  /** raise the simulation temperature */
export function heat(st: EngineState, a: number) {
    st.alpha = Math.max(st.alpha, a);
    if (st.worker) st.worker.postMessage({ t: "reheat", a });
  }

export function animating(st: EngineState, now: number) {
    const o = st.ov;
    if (!o) return false;
    if (o.paths.length) return true;
    return !!o.lvl && now - o.t0 < (o.lvlMax + 1) * WAVE_STEP + 1400;
  }

  /* ---------------------------------------------------------- frame loop */

export function invalidate(st: EngineState) {
    st.dirty = true;
    if (!st.raf && !st.destroyed) st.raf = requestAnimationFrame(() => frame(st));
  }

/** requestAnimationFrame tick: advance simulation/camera, render, emit stats */
export function frame(st: EngineState) {
    st.raf = 0;
    if (st.destroyed) return;
    const now = performance.now();
    let settling = false;
    if (simDriven(st, st.layoutKind)) {
      if (st.alpha > 0.012) {
        settling = true;
        if (!st.worker) {
          const iters = st.nodes.length > 4000 ? 3 : st.nodes.length > 1000 ? 2 : 1;
          for (let i = 0; i < iters; i++) step(st);
        }
      }
    } else if (st.layoutAnim) {
      settling = stepStatic(st);
    }
    if (st.fly) {
      const f = st.fly;
      st.view.x += (f.x - st.view.x) * 0.18;
      st.view.y += (f.y - st.view.y) * 0.18;
      st.view.k += (f.k - st.view.k) * 0.18;
      if (Math.abs(f.x - st.view.x) < 0.5 && Math.abs(f.y - st.view.y) < 0.5 && Math.abs(f.k - st.view.k) < 0.002) st.fly = null;
    }
    if (st.autoFit) {
      const t = fitTarget(st);
      const l = settling ? 0.12 : 0.2;
      st.view.x += (t.x - st.view.x) * l;
      st.view.y += (t.y - st.view.y) * l;
      st.view.k += (t.k - st.view.k) * l;
      if (!settling && Math.abs(t.k - st.view.k) < 0.001) st.autoFit = false;
    }
    render(st, now);
    st.dirty = false;

    st.frames++;
    if (now - st.lastFpsT > 500) {
      st.fps = Math.round((st.frames * 1000) / (now - st.lastFpsT));
      st.frames = 0;
      st.lastFpsT = now;
      st.cb.onStats?.({ fps: st.fps, nodes: st.nodes.length, edges: st.edges.length, mode: st.mode, settling, gl: st.glOk });
    }
    // a selected node keeps the loop alive for its rotating focus ring
    const focusRing = st.selected >= 0 && !!st.nodes[st.selected];
    if (settling || st.autoFit || st.dragging || !!st.fly || focusRing || animating(st, now)) invalidate(st);
    else if (st.fps !== 0) {
      st.fps = 0;
      st.cb.onStats?.({ fps: 0, nodes: st.nodes.length, edges: st.edges.length, mode: st.mode, settling: false, gl: st.glOk });
    }
  }

  /* --------------------------------------------------------------- setup */

export function resize(st: EngineState) {
    const r = st.host.getBoundingClientRect();
    st.w = Math.max(1, r.width);
    st.h = Math.max(1, r.height);
    st.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [st.bgCanvas, st.glCanvas, st.cvCanvas, st.offCanvas]) {
      c.width = Math.round(st.w * st.dpr);
      c.height = Math.round(st.h * st.dpr);
    }
    invalidate(st);
  }

export function applyMode(st: EngineState) {
    let want: RenderMode = st.setting === "auto" ? (st.nodes.length > 1500 ? "webgl" : "canvas") : st.setting;
    if (want === "webgl") {
      if (initGL(st)) st.glOk = true;
      else {
        st.glOk = false;
        want = "canvas";
      }
    }
    st.mode = want;
    st.glCanvas.style.display = want === "webgl" ? "block" : "none";
  }
