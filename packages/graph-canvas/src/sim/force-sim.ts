/**
 * Force layout on typed arrays with a Barnes-Hut quadtree (O(n log n) repulsion).
 * Runs on the main thread for small graphs and inside layout.worker.ts for big ones.
 * Two force models share the integrator: "force" (inverse-square repulsion +
 * springs, d3-style) and "atlas" (ForceAtlas2: degree-weighted linear repulsion,
 * linear attraction, gravity, adaptive speed).
 */
export class ForceSim {
  n = 0;
  x = new Float64Array(0);
  y = new Float64Array(0);
  private vx = new Float64Array(0);
  private vy = new Float64Array(0);
  r = new Float32Array(0);
  /** 1 = held in place (pinned or being dragged) */
  fixed = new Uint8Array(0);
  edges: Int32Array = new Int32Array(0);
  private deg = new Float64Array(0);
  alpha = 1;
  mode: "force" | "atlas" = "force";
  /** per-node mass (1 in force mode, degree + 1 in atlas mode) */
  private mass = new Float64Array(0);
  /** atlas: previous tick's force per node (swing) + adaptive global speed */
  private foldx = new Float64Array(0);
  private foldy = new Float64Array(0);
  private speed = 1;

  // quadtree storage (flat arrays, rebuilt every tick)
  private cx = new Float64Array(0);
  private cy = new Float64Array(0);
  private cm = new Float64Array(0);
  private cs = new Float64Array(0);
  private ch = new Int32Array(0);
  private cb = new Int32Array(0);
  private cells = 0;

  init(x: ArrayLike<number>, y: ArrayLike<number>, r: ArrayLike<number>, fixed: ArrayLike<number>, edges: Int32Array, mode: "force" | "atlas" = "force") {
    this.n = x.length;
    this.x = Float64Array.from(x);
    this.y = Float64Array.from(y);
    this.vx = new Float64Array(this.n);
    this.vy = new Float64Array(this.n);
    this.r = Float32Array.from(r);
    this.fixed = Uint8Array.from(fixed);
    this.edges = edges;
    this.mode = mode;
    this.deg = new Float64Array(this.n).fill(0);
    for (let e = 0; e < edges.length; e++) this.deg[edges[e]]++;
    for (let i = 0; i < this.n; i++) if (!this.deg[i]) this.deg[i] = 1;
    this.mass = new Float64Array(this.n);
    for (let i = 0; i < this.n; i++) this.mass[i] = mode === "atlas" ? this.deg[i] + 1 : 1;
    this.foldx = new Float64Array(this.n);
    this.foldy = new Float64Array(this.n);
    this.speed = 1;
    const cap = this.n * 4 + 16;
    this.cx = new Float64Array(cap);
    this.cy = new Float64Array(cap);
    this.cm = new Float64Array(cap);
    this.cs = new Float64Array(cap);
    this.ch = new Int32Array(cap * 4);
    this.cb = new Int32Array(cap);
  }

  reheat(a: number) {
    this.alpha = Math.max(this.alpha, a);
  }

  private newCell(size: number) {
    const c = this.cells++;
    this.cx[c] = this.cy[c] = this.cm[c] = 0;
    this.cs[c] = size;
    this.cb[c] = -1;
    this.ch.fill(-1, c * 4, c * 4 + 4);
    return c;
  }

  private build() {
    const { n, x, y } = this;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      if (x[i] < x0) x0 = x[i];
      if (x[i] > x1) x1 = x[i];
      if (y[i] < y0) y0 = y[i];
      if (y[i] > y1) y1 = y[i];
    }
    const size = Math.max(x1 - x0, y1 - y0, 1) * 1.001;
    this.cells = 0;
    const root = this.newCell(size);
    // per-cell origin kept in two small arrays aligned with cells
    const ox = new Float64Array(this.cx.length);
    const oy = new Float64Array(this.cx.length);
    ox[root] = x0;
    oy[root] = y0;
    for (let i = 0; i < n; i++) {
      let c = root;
      let depth = 0;
      const m = this.mass[i];
      for (;;) {
        // accumulate centre of mass
        this.cx[c] += x[i] * m;
        this.cy[c] += y[i] * m;
        this.cm[c] += m;
        const hasKids = this.ch[c * 4] >= 0 || this.ch[c * 4 + 1] >= 0 || this.ch[c * 4 + 2] >= 0 || this.ch[c * 4 + 3] >= 0;
        if (!hasKids && this.cb[c] < 0) {
          this.cb[c] = i;
          break;
        }
        if (!hasKids && depth > 40) break; // coincident points
        if (!hasKids) {
          // split: push the resident body down one level
          const j = this.cb[c];
          this.cb[c] = -1;
          const half = this.cs[c] / 2;
          const qj = (x[j] >= ox[c] + half ? 1 : 0) + (y[j] >= oy[c] + half ? 2 : 0);
          const k = this.newCell(half);
          ox[k] = ox[c] + (qj & 1 ? half : 0);
          oy[k] = oy[c] + (qj & 2 ? half : 0);
          this.ch[c * 4 + qj] = k;
          this.cx[k] = x[j] * this.mass[j];
          this.cy[k] = y[j] * this.mass[j];
          this.cm[k] = this.mass[j];
          this.cb[k] = j;
        }
        const half = this.cs[c] / 2;
        const q = (x[i] >= ox[c] + half ? 1 : 0) + (y[i] >= oy[c] + half ? 2 : 0);
        let k = this.ch[c * 4 + q];
        if (k < 0) {
          k = this.newCell(half);
          ox[k] = ox[c] + (q & 1 ? half : 0);
          oy[k] = oy[c] + (q & 2 ? half : 0);
          this.ch[c * 4 + q] = k;
        }
        c = k;
        depth++;
      }
    }
  }

  /**
   * Positional collision pass on a uniform grid (near O(n)). Repulsion and
   * springs alone still let discs overlap, which stacks edges and labels; this
   * keeps a small gap between node bodies. Fixed nodes push their neighbours.
   */
  private collide(strength = 0.6) {
    const { n, x, y, r, fixed } = this;
    if (n < 2) return;
    const pad = 14;
    let maxR = 8;
    for (let i = 0; i < n; i++) if (r[i] > maxR) maxR = r[i];
    const cell = Math.max(36, maxR * 2 + pad);
    const grid = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(x[i] / cell), cy = Math.floor(y[i] / cell);
      const key = (cx * 73856093) ^ (cy * 19349663);
      const bucket = grid.get(key);
      if (bucket) bucket.push(i);
      else grid.set(key, [i]);
    }
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(x[i] / cell), cy = Math.floor(y[i] / cell);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const bucket = grid.get((gx * 73856093) ^ (gy * 19349663));
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            let dx = x[j] - x[i], dy = y[j] - y[i];
            let d2 = dx * dx + dy * dy;
            const minD = r[i] + r[j] + pad;
            if (d2 >= minD * minD) continue;
            if (fixed[i] && fixed[j]) continue;
            if (d2 < 0.01) {
              dx = (j % 2 ? 1 : -1) * 0.6;
              dy = (i % 2 ? 1 : -1) * 0.6;
              d2 = dx * dx + dy * dy;
            }
            const d = Math.sqrt(d2);
            const push = ((minD - d) * strength) / d;
            const px = dx * push, py = dy * push;
            if (fixed[i]) {
              x[j] += px; y[j] += py;
            } else if (fixed[j]) {
              x[i] -= px; y[i] -= py;
            } else {
              x[i] -= px / 2; y[i] -= py / 2;
              x[j] += px / 2; y[j] += py / 2;
            }
          }
        }
      }
    }
  }

  /** one iteration; returns false once the layout has cooled down */
  tick(): boolean {
    const { n } = this;
    if (!n || this.alpha < 0.012) return false;
    if (this.mode === "atlas") return this.tickAtlas();
    const a = this.alpha;
    const { x, y, vx, vy } = this;
    const K = 14000; // repulsion strength (inverse-square)
    const theta2 = 0.81;
    this.build();
    const stack = new Int32Array(256);
    for (let i = 0; i < n; i++) {
      let sp = 0;
      stack[sp++] = 0;
      let fx = 0;
      let fy = 0;
      const px = x[i], py = y[i];
      while (sp) {
        const c = stack[--sp];
        const m = this.cm[c];
        if (!m) continue;
        const mx = this.cx[c] / m;
        const my = this.cy[c] / m;
        let dx = px - mx;
        let dy = py - my;
        let d2 = dx * dx + dy * dy;
        const leaf = this.cb[c] >= 0;
        if (leaf) {
          if (this.cb[c] === i) continue;
        } else if (this.cs[c] * this.cs[c] / (d2 || 1) >= theta2) {
          // too close to approximate: open the cell
          for (let q = 0; q < 4; q++) {
            const k = this.ch[c * 4 + q];
            if (k >= 0 && sp < 252) stack[sp++] = k;
          }
          continue;
        }
        if (d2 < 1) {
          dx = Math.random() - 0.5;
          dy = Math.random() - 0.5;
          d2 = 1;
        }
        const f = Math.min((K * m) / d2, 12) / Math.sqrt(d2);
        fx += dx * f;
        fy += dy * f;
      }
      vx[i] += fx * a * 0.4;
      vy[i] += fy * a * 0.4;
    }
    const E = this.edges;
    const deg = this.deg;
    for (let e = 0; e < E.length; e += 2) {
      const s = E[e], t = E[e + 1];
      const dx = x[t] - x[s];
      const dy = y[t] - y[s];
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const rest = 85 + this.r[s] + this.r[t];
      // spring strength falls with degree and hubs move less (as in d3-force), which keeps big graphs stable
      const strength = 1 / Math.min(deg[s], deg[t]);
      const bias = deg[s] / (deg[s] + deg[t]);
      const k = ((d - rest) / d) * 0.6 * a * strength;
      vx[s] += dx * k * (1 - bias); vy[s] += dy * k * (1 - bias);
      vx[t] -= dx * k * bias; vy[t] -= dy * k * bias;
    }
    const g = 0.004 * a;
    for (let i = 0; i < n; i++) {
      vx[i] -= x[i] * g;
      vy[i] -= y[i] * g;
      if (this.fixed[i]) {
        vx[i] = vy[i] = 0;
        continue;
      }
      vx[i] *= 0.72;
      vy[i] *= 0.72;
      const sp = Math.hypot(vx[i], vy[i]);
      if (sp > 18) {
        vx[i] *= 18 / sp;
        vy[i] *= 18 / sp;
      }
      x[i] += vx[i];
      y[i] += vy[i];
    }
    this.collide();
    this.alpha *= 0.986;
    return true;
  }

  /**
   * ForceAtlas2 iteration (Jacomy et al.): degree-weighted linear repulsion,
   * linear attraction, constant gravity, per-node swing caps and an adaptive
   * global speed. Same cooling/integrator as force mode, so it settles alike.
   */
  private tickAtlas(): boolean {
    const { n } = this;
    const a = this.alpha;
    const { x, y, vx, vy } = this;
    const kr = 10; // repulsion (scaling ratio)
    const ka = 0.05; // attraction per unit distance
    const kg = 1.0; // gravity
    const theta2 = 0.81;
    this.build();
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    // repulsion: Fr = kr * mi * mcell / d, away from the cell
    const stack = new Int32Array(256);
    for (let i = 0; i < n; i++) {
      let sp = 0;
      stack[sp++] = 0;
      let rx = 0;
      let ry = 0;
      const px = x[i], py = y[i];
      const mi = this.mass[i];
      while (sp) {
        const c = stack[--sp];
        const m = this.cm[c];
        if (!m) continue;
        const mx = this.cx[c] / m;
        const my = this.cy[c] / m;
        let dx = px - mx;
        let dy = py - my;
        const d2 = dx * dx + dy * dy;
        const leaf = this.cb[c] >= 0;
        if (leaf) {
          if (this.cb[c] === i) continue;
        } else if (this.cs[c] * this.cs[c] / (d2 || 1) >= theta2) {
          for (let q = 0; q < 4; q++) {
            const k = this.ch[c * 4 + q];
            if (k >= 0 && sp < 252) stack[sp++] = k;
          }
          continue;
        }
        let d = Math.sqrt(d2);
        if (d < 1) {
          dx = Math.random() - 0.5;
          dy = Math.random() - 0.5;
          d = 1;
        }
        const f = Math.min((kr * mi * m) / d, 12) / d;
        rx += dx * f;
        ry += dy * f;
      }
      fx[i] = rx;
      fy[i] = ry;
    }
    // attraction: Fa = ka * d along each edge
    const E = this.edges;
    for (let e = 0; e < E.length; e += 2) {
      const s = E[e], t = E[e + 1];
      if (s === t) continue;
      const dx = x[t] - x[s];
      const dy = y[t] - y[s];
      fx[s] += dx * ka; fy[s] += dy * ka;
      fx[t] -= dx * ka; fy[t] -= dy * ka;
    }
    // gravity: constant pull toward the origin, scaled by mass
    for (let i = 0; i < n; i++) {
      const gd = Math.hypot(x[i], y[i]) || 1;
      const g = (kg * this.mass[i]) / gd;
      fx[i] -= x[i] * g;
      fy[i] -= y[i] * g;
    }
    // swing caps + adaptive global speed
    let totalSwing = 0;
    let totalTraction = 0;
    for (let i = 0; i < n; i++) {
      const mi = this.mass[i];
      const swing = Math.hypot(fx[i] - this.foldx[i], fy[i] - this.foldy[i]);
      const fn = Math.hypot(fx[i], fy[i]);
      totalSwing += mi * swing;
      totalTraction += mi * fn;
      if (swing > 0) {
        const cap = Math.min(1, (2 * fn) / swing);
        fx[i] *= cap;
        fy[i] *= cap;
      }
      this.foldx[i] = fx[i];
      this.foldy[i] = fy[i];
    }
    const target = totalTraction / Math.max(totalSwing, 1e-9);
    this.speed += (Math.min(Math.max(target, 0.1), 10) - this.speed) * 0.2;
    this.speed = Math.min(Math.max(this.speed, 0.05), 3);
    const step = a * 0.4 * this.speed;
    for (let i = 0; i < n; i++) {
      vx[i] += fx[i] * step;
      vy[i] += fy[i] * step;
      if (this.fixed[i]) {
        vx[i] = vy[i] = 0;
        continue;
      }
      vx[i] *= 0.72;
      vy[i] *= 0.72;
      const sp = Math.hypot(vx[i], vy[i]);
      if (sp > 18) {
        vx[i] *= 18 / sp;
        vy[i] *= 18 / sp;
      }
      x[i] += vx[i];
      y[i] += vy[i];
    }
    this.collide();
    this.alpha *= 0.986;
    return true;
  }
}
