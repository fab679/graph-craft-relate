/** Neighbourhood focus, edge visibility, heat. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { E, Focus } from "../model/model";

  /* ------------------------------------------------------------- focus */

export function bfsSet(st: EngineState, start: number, depth: number) {
    const seen = new Map<number, number>([[start, 0]]);
    const q = [start];
    for (let h = 0; h < q.length; h++) {
      const d = seen.get(q[h])!;
      if (d >= depth) continue;
      for (const v of st.adj[q[h]])
        if (!seen.has(v)) {
          seen.set(v, d + 1);
          q.push(v);
        }
    }
    return new Set(seen.keys());
  }

export function computeFocus(st: EngineState): Focus {
    const key = `${st.hover}|${st.selected}|${st.hops}|${st.hideOthers}|${st.topo}`;
    if (key === st.focusKey) return st.focus;
    st.focusKey = key;
    let set: Set<number> | null = null;
    let hide: Set<number> | null = null;
    let fid = -1;
    const hopsOn = st.selected >= 0 && st.hops > 0;
    if (hopsOn) {
      set = bfsSet(st, st.selected, st.hops);
      fid = st.hops <= 1 ? st.selected : -1;
      if (st.hideOthers) hide = set;
    }
    if (st.hover >= 0 && !hide) {
      set = bfsSet(st, st.hover, 1);
      fid = st.hover;
    }
    return { set, hide, fid };
  }

export function isHot(st: EngineState, e: E) {
    const f = st.focus;
    if (!f.set || !f.set.has(e.s) || !f.set.has(e.t)) return false;
    return f.fid < 0 || e.s === f.fid || e.t === f.fid;
  }
export function edgeShown(st: EngineState, e: E) {
    const h = st.focus.hide;
    return !h || (h.has(e.s) && h.has(e.t));
  }
