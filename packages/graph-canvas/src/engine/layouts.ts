/** Layouts: static placement, force/atlas simulation sync, geo. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { latLng, merc } from "../geom/geo";
import { N, WORKER_MIN } from "../model/model";
import { LayoutKind } from "../model/types";
import { invalidate } from "./render";

  /** run a layout. Sim-driven kinds resume physics; others animate nodes to computed targets. */
export function applyLayout(st: EngineState, kind: LayoutKind) {
    st.layoutKind = kind;
    if (kind !== "geo") {
      st.geo = null;
      st.geoLocated.clear();
    }
    if (kind === "geo") {
      // geo.rs geo_init: anchors teleport to map spots, loose nodes keep
      // their spots and settle around the anchors through the atlas sim.
      if (!st.nodes.length) {
        st.geo = null;
        st.geoLocated.clear();
      }
      computeLayout(st, "geo");
      if (!st.geo) {
        // no located nodes: circular init, atlas settles from there
        for (const n of st.nodes) {
          n.x = n.tx;
          n.y = n.ty;
          n.fixed = false;
        }
      } else {
        for (const n of st.nodes) {
          const anchor = st.geoLocated.has(n.id);
          if (anchor && !n.pinned) {
            n.x = n.tx;
            n.y = n.ty;
          }
          n.fixed = anchor;
        }
      }
      st.alpha = 1;
      st.layoutAnim = false;
      syncSim(st);
    } else if (simDriven(st, kind)) {
      for (const n of st.nodes) n.fixed = false;
      st.alpha = 1;
      st.layoutAnim = false;
      syncSim(st);
    } else {
      // static layouts skip fixed nodes: release geo anchors (pins still hold via n.pinned)
      for (const n of st.nodes) n.fixed = false;
      computeLayout(st, kind);
      relaxOverlaps(st);
      st.layoutAnim = true;
    }
    st.autoFit = true;
    invalidate(st);
  }
export function relayout(st: EngineState) {
    applyLayout(st, st.layoutKind);
  }

  /** layouts driven by the live simulation (main thread or worker) */
export function simDriven(st: EngineState, kind: LayoutKind) {
    return kind === "force" || kind === "atlas" || kind === "geo";
  }

/** Simple overlap relaxation on target positions for static layouts.
 *  Pushes overlapping nodes apart while keeping pinned nodes fixed. */
function relaxOverlaps(st: EngineState, passes = 4) {
  const ns = st.nodes;
  if (ns.length < 2 || ns.length > 2500) return; // skip huge graphs (O(n^2) naive)
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < ns.length; i++) {
      const a = ns[i];
      for (let j = i + 1; j < ns.length; j++) {
        const b = ns[j];
        let dx = b.tx - a.tx;
        let dy = b.ty - a.ty;
        let d2 = dx * dx + dy * dy;
        const minD = (a.r || 10) + (b.r || 10) + 14;
        if (d2 >= minD * minD) continue;
        if (d2 < 0.01) { dx = (j % 2 ? 1 : -1) * 0.5; dy = (i % 2 ? 1 : -1) * 0.5; d2 = dx * dx + dy * dy; }
        const d = Math.sqrt(d2);
        const push = (minD - d) / 2;
        const ux = dx / d, uy = dy / d;
        if (!a.pinned && !a.fixed) { a.tx -= ux * push; a.ty -= uy * push; }
        if (!b.pinned && !b.fixed) { b.tx += ux * push; b.ty += uy * push; }
      }
    }
  }
}

  /** world position of a located node's map spot under the current geo frame */
export function mapSpot(st: EngineState, n: N): [number, number] | null {
    const g = st.geo;
    if (!g) return null;
    const ll = latLng(n.properties);
    if (!ll) return null;
    const [u, v] = merc(ll[0], ll[1]);
    return [(u - g.cu) * g.scale, (v - g.cv) * g.scale];
  }

export function computeLayout(st: EngineState, kind: LayoutKind) {
    const ns = st.nodes;
    const N = ns.length;
    // geo is sim-driven but still needs its targets (map spots) computed
    if (!N || (simDriven(st, kind) && kind !== "geo")) return;
    const put = (i: number, x: number, y: number) => {
      if (ns[i].pinned) {
        ns[i].tx = ns[i].x;
        ns[i].ty = ns[i].y;
      } else {
        ns[i].tx = x;
        ns[i].ty = y;
      }
    };
    const byType = [...ns.keys()].sort((a, b) => ns[a].type.localeCompare(ns[b].type) || ns[b].deg - ns[a].deg);
    const byDeg = [...ns.keys()].sort((a, b) => ns[b].deg - ns[a].deg);
    const root = st.selected >= 0 ? st.selected : byDeg[0];

    if (kind === "circular") {
      const R = Math.max(160, (N * 40) / (2 * Math.PI));
      let seq = [...byType];
      const ang = new Map<number, number>();
      for (let pass = 0; pass < 2; pass++) {
        seq.forEach((i, j) => ang.set(i, (j / N) * 2 * Math.PI));
        seq = orderRing(st, seq, (i) => ang.get(i) ?? null);
      }
      seq.forEach((i, j) => put(i, Math.cos((j / N) * 2 * Math.PI - Math.PI / 2) * R, Math.sin((j / N) * 2 * Math.PI - Math.PI / 2) * R));
    } else if (kind === "grid") {
      // BFS order keeps neighbours adjacent in the fill sequence: fewer long crossings
      const { order } = levelsFrom(st, root);
      const seen = new Set(order);
      const seq = [...order, ...byType.filter((i) => !seen.has(i))];
      const cols = Math.ceil(Math.sqrt(N * 1.2));
      const rows = Math.ceil(N / cols);
      seq.forEach((i, j) => put(i, ((j % cols) - (cols - 1) / 2) * 86, (Math.floor(j / cols) - (rows - 1) / 2) * 86));
    } else if (kind === "concentric") {
      let ring = 0;
      let placed = 0;
      while (placed < N) {
        const cap = ring === 0 ? 1 : Math.max(6, Math.round(ring * 7));
        let members = byDeg.slice(placed, placed + cap);
        const ang = new Map<number, number>();
        for (let pass = 0; pass < 2; pass++) {
          members.forEach((i, j) => ang.set(i, (j / members.length) * 2 * Math.PI));
          members = orderRing(st, members, (i) => ang.get(i) ?? null);
        }
        members.forEach((i, j) => {
          const a = (j / members.length) * 2 * Math.PI;
          const R = Math.max(ring * 96, (members.length * 38) / (2 * Math.PI));
          put(i, Math.cos(a) * R, Math.sin(a) * R);
        });
        placed += members.length;
        ring++;
      }
    } else if (kind === "radial") {
      const { lvl, order } = levelsFrom(st, root);
      let max = 0;
      for (const l of lvl) if (l > max) max = l;
      const rings: number[][] = Array.from({ length: max + 2 }, () => []);
      order.forEach((i) => rings[lvl[i]].push(i));
      ns.forEach((_, i) => lvl[i] < 0 && rings[max + 1].push(i));
      const ang = new Map<number, number>();
      let prevR = 0;
      rings.forEach((members, l) => {
        if (!members.length) return;
        const R = l === 0 ? 0 : Math.max(prevR + 108, (members.length * 38) / (2 * Math.PI));
        prevR = R;
        // each ring inherits angles from already-placed neighbours (fans stay together)
        const seq = l <= 1 ? members : orderRing(st, members, (i) => ang.get(i) ?? null);
        seq.forEach((i, j) => {
          const a = (j / seq.length) * 2 * Math.PI;
          ang.set(i, a);
          put(i, Math.cos(a) * R, Math.sin(a) * R);
        });
      });
    } else if (kind === "tree" || kind === "treeH") {
      const level = new Int32Array(N).fill(-1);
      const seq: number[] = [];
      const sources = [root, ...byDeg];
      for (const s of sources) {
        if (level[s] >= 0) continue;
        level[s] = 0;
        const q = [s];
        for (let h = 0; h < q.length; h++) {
          seq.push(q[h]);
          for (const v of st.adj[q[h]])
            if (level[v] < 0) {
              level[v] = level[q[h]] + 1;
              q.push(v);
            }
        }
      }
      const rows = new Map<number, number[]>();
      for (const i of seq) {
        const r = rows.get(level[i]);
        if (r) r.push(i);
        else rows.set(level[i], [i]);
      }
      const depth = Math.max(...rows.keys());
      // Sugiyama-style sweeps: order each level by the barycenter of its
      // neighbours so edges stop crossing over each other
      const pos = new Map<number, number>();
      const orderLevel = (l: number) => {
        const members = rows.get(l)!;
        const w = (i: number, fallback: number) => {
          let s = 0, c = 0;
          for (const v of st.adj[i]) {
            const p = pos.get(v);
            if (p !== undefined) {
              s += p;
              c++;
            }
          }
          return c ? s / c : fallback;
        };
        members
          .map((i, j) => [w(i, j), j, i] as const)
          .sort((a, b) => a[0] - b[0] || a[1] - b[1])
          .forEach(([, , i], j) => {
            members[j] = i;
            pos.set(i, j);
          });
      };
      rows.get(0)?.forEach((i, j) => pos.set(i, j));
      for (let pass = 0; pass < 2; pass++) {
        for (let l = 1; l <= depth; l++) if (rows.has(l)) orderLevel(l);
        for (let l = depth - 1; l >= 1; l--) if (rows.has(l)) orderLevel(l);
      }
      const horizontal = kind === "treeH";
      for (const [l, members] of rows)
        members.forEach((i, j) => {
          const along = (j - (members.length - 1) / 2) * 80;
          const down = (l - depth / 2) * 128;
          if (horizontal) put(i, down, along);
          else put(i, along, down);
        });
    } else if (kind === "geo") {
      // geo.rs geo_init: located nodes pin to map spots; loose nodes keep
      // their current spots and settle around the anchors via the atlas sim.
      const m = new Map<number, [number, number]>();
      const located: number[] = [];
      ns.forEach((n, i) => {
        const ll = latLng(n.properties);
        if (ll) {
          m.set(i, merc(ll[0], ll[1]));
          located.push(i);
        }
      });
      st.geoLocated = new Set(located.map((i) => ns[i].id));
      if (!located.length) {
        st.geo = null;
        computeLayout(st, "circular");
        return;
      }
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const i of located) {
        const [u, v] = m.get(i)!;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u);
        v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      const scale = Math.min(2 ** 28, Math.max(256, 900 / Math.max(u1 - u0, v1 - v0, 1e-9)));
      st.geo = { cu, cv, scale };
      ns.forEach((n, i) => {
        if (m.has(i)) {
          const [u, v] = m.get(i)!;
          put(i, (u - cu) * scale, (v - cv) * scale);
        } else {
          put(i, n.x, n.y);
        }
      });
    } else if (kind === "cluster") {
      const types = [...new Set(ns.map((n) => n.type))];
      const groupsOf = types.map((t) => ns.map((n, i) => (n.type === t ? i : -1)).filter((i) => i >= 0));
      const Rc = Math.max(0, types.length > 1 ? 150 + Math.sqrt(N) * 44 : 0);
      groupsOf.forEach((members, ti) => {
        const a = (ti / types.length) * 2 * Math.PI - Math.PI / 2;
        const cx = Math.cos(a) * Rc;
        const cy = Math.sin(a) * Rc;
        members
          .sort((p, q) => ns[q].deg - ns[p].deg)
          .forEach((i, j) => put(i, cx + Math.sqrt(j + 0.5) * 36 * Math.cos(j * 2.39996), cy + Math.sqrt(j + 0.5) * 36 * Math.sin(j * 2.39996)));
      });
    } else if (kind === "bipartite") {
      // Two-column layout: left = nodes with more outgoing than incoming in view, right = others; fallback split by type halves
      const outDeg = new Int32Array(N);
      for (const e of st.edges) { if (e.s >= 0 && e.s < N) outDeg[e.s]++; }
      const inDeg = new Int32Array(N);
      for (const e of st.edges) { if (e.t >= 0 && e.t < N) inDeg[e.t]++; }
      let left = ns.map((_, i) => i).filter((i) => outDeg[i] > inDeg[i]);
      let right = ns.map((_, i) => i).filter((i) => outDeg[i] <= inDeg[i]);
      if (!left.length || !right.length) { const mid = Math.ceil(N / 2); left = byDeg.slice(0, mid); right = byDeg.slice(mid); }
      const placeCol = (arr: number[], x: number) => {
        arr.sort((a, b) => ns[a].type.localeCompare(ns[b].type) || ns[b].deg - ns[a].deg);
        const h = Math.max(92, (arr.length - 1) * 76);
        arr.forEach((i, j) => put(i, x, (j - (arr.length - 1) / 2) * 76));
      };
      const sep = Math.max(260, Math.sqrt(N) * 34);
      placeCol(left, -sep / 2);
      placeCol(right, sep / 2);
    } else if (kind === "timeline") {
      const parseT = (v: unknown): number | null => {
        if (v == null) return null;
        const s = String(v).trim();
        if (!s) return null;
        const n = Date.parse(s);
        if (!Number.isNaN(n)) return n;
        const m = s.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
        if (m) return Date.UTC(+m[1], +(m[2] || "1") - 1, +(m[3] || "1"));
        return null;
      };
      const tOf = (n: N): number | null => {
        const p = n.properties || {};
        for (const k of Object.keys(p)) {
          if (/date|time|year|created|updated|start|end/i.test(k)) {
            const t = parseT(p[k]); if (t != null) return t;
          }
        }
        for (const v of Object.values(p)) { const t = parseT(v); if (t != null) return t; }
        return null;
      };
      const times = ns.map((n, i) => ({ i, t: tOf(n) }));
      const dated = times.filter((x) => x.t != null) as { i: number; t: number }[];
      if (!dated.length) { computeLayout(st, "grid"); return; }
      let t0 = Infinity, t1 = -Infinity;
      for (const x of dated) { if (x.t < t0) t0 = x.t; if (x.t > t1) t1 = x.t; }
      const span = Math.max(1, t1 - t0);
      const W = Math.max(600, Math.sqrt(N) * 180);
      const H = Math.max(260, Math.sqrt(N) * 90);
      const xFor = (t: number) => ((t - t0) / span - 0.5) * W;
      // lanes by type for readability
      const types = [...new Set(ns.map((n) => n.type))];
      const lane = new Map(types.map((t, i) => [t, (i - (types.length - 1) / 2) * Math.max(60, H / Math.max(1, types.length))]));
      // stack nodes sharing similar x in each lane
      const buckets = new Map<string, number>();
      dated.forEach((x) => {
        const n = ns[x.i];
        const bx = Math.round(xFor(x.t) / 52);
        const key = `${n.type}:${bx}`;
        const k = buckets.get(key) ?? 0; buckets.set(key, k + 1);
        put(x.i, xFor(x.t), (lane.get(n.type) ?? 0) + k * 30);
      });
      // undated nodes go to the right side
      const undated = times.filter((x) => x.t == null);
      undated.forEach((x, j) => {
        const n = ns[x.i];
        put(x.i, W / 2 + 120, (lane.get(n.type) ?? 0) + j * 28);
      });
    }
  }

export function stepStatic(st: EngineState): boolean {
    let moving = false;
    for (const n of st.nodes) {
      if (n.fixed || n.pinned) continue;
      const dx = n.tx - n.x;
      const dy = n.ty - n.y;
      if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) {
        n.x += dx * 0.2;
        n.y += dy * 0.2;
        moving = true;
      } else {
        n.x = n.tx;
        n.y = n.ty;
      }
    }
    if (!moving) st.layoutAnim = false;
    return moving;
  }

  /** push current node state into the simulation (main-thread or worker) */
export function syncSim(st: EngineState) {
    const ns = st.nodes;
    const x = new Float64Array(ns.length), y = new Float64Array(ns.length), r = new Float32Array(ns.length), f = new Uint8Array(ns.length);
    ns.forEach((n, i) => {
      x[i] = n.x; y[i] = n.y; r[i] = n.r; f[i] = n.pinned || n.fixed ? 1 : 0;
    });
    const e = new Int32Array(st.edges.length * 2);
    st.edges.forEach((ed, i) => {
      e[i * 2] = ed.s;
      e[i * 2 + 1] = ed.t;
    });
    if (ns.length > WORKER_MIN && !st.worker && typeof Worker !== "undefined") {
      try {
        const w = new Worker(new URL("../sim/layout.worker.ts", import.meta.url), { type: "module" });
        w.onmessage = (ev: MessageEvent<{ t: string; p: Float32Array; alpha: number }>) => {
          const { p, alpha } = ev.data;
          if (p.length !== st.nodes.length * 2) return; // stale message from before a data change
          st.nodes.forEach((n, i) => {
            if (n.fixed || n.pinned || !simDriven(st, st.layoutKind)) return;
            n.x = n.tx = p[i * 2];
            n.y = n.ty = p[i * 2 + 1];
          });
          st.alpha = alpha;
          invalidate(st);
        };
        w.onerror = () => {
          w.terminate();
          if (st.worker === w) st.worker = null;
        };
        st.worker = w;
      } catch {
        st.worker = null;
      }
    }
    if (ns.length <= WORKER_MIN && st.worker) {
      st.worker.terminate();
      st.worker = null;
    }
    const mode = st.layoutKind === "atlas" || st.layoutKind === "geo" ? "atlas" : "force";
    if (st.worker) st.worker.postMessage({ t: "init", x, y, r, fixed: f, edges: e, alpha: st.alpha, mode });
    else st.sim.init(x, y, r, f, e, mode);
  }

  /* -------------------------------------------------------------- layouts */

export function levelsFrom(st: EngineState, root: number) {
    const lvl = new Int32Array(st.nodes.length).fill(-1);
    const order: number[] = [];
    lvl[root] = 0;
    const q = [root];
    for (let h = 0; h < q.length; h++) {
      order.push(q[h]);
      for (const v of st.adj[q[h]])
        if (lvl[v] < 0) {
          lvl[v] = lvl[q[h]] + 1;
          q.push(v);
        }
    }
    return { lvl, order };
  }

  /**
   * Crossing reduction for ring layouts: sort members by the circular mean
   * angle of their neighbours, so connected nodes sit near each other.
   * Neighbours without an angle yet are ignored (stable sort keeps their order).
   */
export function orderRing(st: EngineState, members: number[], angleOf: (i: number) => number | null): number[] {
    const mean = (i: number) => {
      let sx = 0, sy = 0, c = 0;
      for (const v of st.adj[i]) {
        const a = angleOf(v);
        if (a === null) continue;
        sx += Math.cos(a);
        sy += Math.sin(a);
        c++;
      }
      return c ? Math.atan2(sy / c, sx / c) : (angleOf(i) ?? 0);
    };
    return [...members].sort((a, b) => mean(a) - mean(b));
  }
  /** how many nodes carry coordinates (for the map layout) */
export function geoCount(st: EngineState) {
    return st.nodes.filter((n) => latLng(n.properties)).length;
  }
export function setPinned(st: EngineState, ids: string[]) {
    st.pinnedIds = new Set(ids);
    st.pinnedList = [];
    st.nodes.forEach((n, i) => {
      n.pinned = st.pinnedIds.has(n.id);
      if (n.pinned) st.pinnedList.push(i);
    });
    if (st.worker) syncSim(st);
    invalidate(st);
  }
  /** hops = neighbourhood depth around the selected node (0 turns focus off) */
export function setHops(st: EngineState, hops: number, hideOthers: boolean) {
    st.hops = hops;
    st.hideOthers = hideOthers;
    st.topo++;
    invalidate(st);
  }
