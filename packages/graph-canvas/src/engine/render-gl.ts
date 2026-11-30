/** WebGL renderer: init, edge/node buffers, draw. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import { AR, arrow } from "../geom/geometry";
import { FBuf, FS_LINE, FS_NODE, VS_LINE, VS_NODE, compile } from "../style/shaders";
import { THEME, hex } from "../style/theme";
import { edgeShown, isHot } from "./focus";
import { edgeGeom } from "./edge-geom";

export function initGL(st: EngineState): boolean {
    if (st.gl) return true;
    try {
      const gl = st.glCanvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: true });
      if (!gl) return false;
      st.progLine = compile(gl, VS_LINE, FS_LINE);
      st.progNode = compile(gl, VS_NODE, FS_NODE);
      st.bufLineGL = gl.createBuffer()!;
      st.bufTriGL = gl.createBuffer()!;
      st.bufNodeGL = gl.createBuffer()!;
      st.gl = gl;
      return true;
    } catch {
      return false;
    }
  }

export function drawGL(st: EngineState) {
    const gl = st.gl!;
    const th = THEME[st.theme];
    const { x: vx, y: vy, k } = st.view;
    const hide = st.focus.hide;
    const fs = st.focus.set;
    gl.viewport(0, 0, st.glCanvas.width, st.glCanvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const ns = st.nodes;
    const es = st.edges;
    const L = st.lineBuf;
    const T = st.triBuf;
    L.reset();
    T.reset();
    const withArrows = k > 0.35 && es.length < 6000;
    const baseA = es.length > 5000 ? 0.5 : 0.9;
    // level of detail: when zoomed far out on huge graphs, draw every third edge
    const stride = es.length > 40000 && k < 0.12 ? 3 : 1;
    let ei = -1;
    for (const e of es) {
      ei++;
      if (stride > 1 && ei % stride) continue;
      if (!edgeShown(st, e)) continue;
      const hot = isHot(st, e);
      const c = e.frgb;
      const a = hot ? 1 : fs ? th.dim : baseA;
      const s = ns[e.s];
      const t = ns[e.t];
      const straight = e.s !== e.t && !e.curve;
      const g = straight ? null : edgeGeom(st, e, 1, 0, 0);
      if (straight) {
        L.v6(s.x, s.y, c[0], c[1], c[2], a);
        L.v6(t.x, t.y, c[0], c[1], c[2], a);
      }
      else if (g) {
        let px = g.ax, py = g.ay;
        for (let j = 1; j <= 10; j++) {
          const u = j / 10, m = 1 - u;
          const qx = m * m * g.ax + 2 * m * u * g.cx + u * u * g.bx;
          const qy = m * m * g.ay + 2 * m * u * g.cy + u * u * g.by;
          L.v6(px, py, c[0], c[1], c[2], a);
          L.v6(qx, qy, c[0], c[1], c[2], a);
          px = qx; py = qy;
        }
      }
      if (withArrows) {
        const size = 7 / k;
        const bx = g ? g.bx : t.x, by = g ? g.by : t.y;
        const fx = g ? g.cx : s.x, fy = g ? g.cy : s.y;
        const self = !!g?.self;
        const far = self || Math.hypot(bx - fx, by - fy) > t.r + s.r + size;
        if (far && arrow(bx, by, fx, fy, self ? 2 / k : t.r, size, size * 0.45)) {
          T.v6(AR[0], AR[1], c[0], c[1], c[2], a);
          T.v6(AR[2], AR[3], c[0], c[1], c[2], a);
          T.v6(AR[4], AR[5], c[0], c[1], c[2], a);
        }
      }
    }

    gl.useProgram(st.progLine);
    gl.uniform2f(gl.getUniformLocation(st.progLine, "u_res"), st.w, st.h);
    gl.uniform3f(gl.getUniformLocation(st.progLine, "u_view"), vx, vy, k);
    const drawArr = (buf: WebGLBuffer, b: FBuf, mode: number) => {
      if (!b.n) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, b.view(), gl.DYNAMIC_DRAW);
      const pos = gl.getAttribLocation(st.progLine, "a_pos");
      const col = gl.getAttribLocation(st.progLine, "a_col");
      gl.enableVertexAttribArray(pos);
      gl.enableVertexAttribArray(col);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(col, 4, gl.FLOAT, false, 24, 8);
      gl.drawArrays(mode, 0, b.n / 6);
    };
    drawArr(st.bufLineGL, L, gl.LINES);
    drawArr(st.bufTriGL, T, gl.TRIANGLES);

    const NB = st.nodeBuf;
    NB.reset();
    for (let i = 0; i < ns.length; i++) {
      if (hide && !hide.has(i)) continue;
      const n = ns[i];
      const c = n.crgb;
      NB.v7(n.x, n.y, n.r, c[0], c[1], c[2], fs && !fs.has(i) ? th.dim + 0.1 : 1);
    }
    gl.useProgram(st.progNode);
    gl.uniform2f(gl.getUniformLocation(st.progNode, "u_res"), st.w, st.h);
    gl.uniform3f(gl.getUniformLocation(st.progNode, "u_view"), vx, vy, k);
    gl.uniform1f(gl.getUniformLocation(st.progNode, "u_dpr"), st.dpr);
    const rc = hex(th.ring);
    gl.uniform3f(gl.getUniformLocation(st.progNode, "u_ring"), rc[0], rc[1], rc[2]);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.bufNodeGL);
    gl.bufferData(gl.ARRAY_BUFFER, NB.view(), gl.DYNAMIC_DRAW);
    const p = gl.getAttribLocation(st.progNode, "a_pos");
    const s = gl.getAttribLocation(st.progNode, "a_size");
    const c = gl.getAttribLocation(st.progNode, "a_col");
    gl.enableVertexAttribArray(p);
    gl.enableVertexAttribArray(s);
    gl.enableVertexAttribArray(c);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(s, 1, gl.FLOAT, false, 28, 8);
    gl.vertexAttribPointer(c, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.POINTS, 0, NB.n / 7);
  }
