/** WebGL shaders + program setup + the growable float buffer. */

export const VS_LINE = `attribute vec2 a_pos;attribute vec4 a_col;uniform vec2 u_res;uniform vec3 u_view;varying vec4 v_col;
void main(){vec2 s=a_pos*u_view.z+u_view.xy;vec2 c=s/u_res*2.0-1.0;gl_Position=vec4(c.x,-c.y,0.0,1.0);v_col=a_col;}`;
export const FS_LINE = `precision mediump float;varying vec4 v_col;void main(){gl_FragColor=v_col;}`;
export const VS_NODE = `attribute vec2 a_pos;attribute float a_size;attribute vec4 a_col;uniform vec2 u_res;uniform vec3 u_view;uniform float u_dpr;varying vec4 v_col;
void main(){vec2 s=a_pos*u_view.z+u_view.xy;vec2 c=s/u_res*2.0-1.0;gl_Position=vec4(c.x,-c.y,0.0,1.0);
gl_PointSize=clamp(a_size*u_view.z*2.0*u_dpr,2.0,128.0);v_col=a_col;}`;
export const FS_NODE = `precision mediump float;varying vec4 v_col;uniform vec3 u_ring;
void main(){vec2 p=gl_PointCoord*2.0-1.0;float d=length(p);if(d>1.0)discard;
vec3 col=mix(v_col.rgb,u_ring,smoothstep(0.76,0.82,d));
float a=v_col.a*(1.0-smoothstep(0.93,1.0,d));gl_FragColor=vec4(col,a);}`;

export function compile(gl: WebGLRenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
  return p;
}

/** growable float buffer */
export class FBuf {
  a = new Float32Array(8192);
  n = 0;
  reset() {
    this.n = 0;
  }
  private ensure(extra: number) {
    if (this.n + extra <= this.a.length) return;
    const b = new Float32Array(Math.max(this.a.length * 2, this.n + extra));
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
  v6(x: number, y: number, r: number, g: number, b: number, a: number) {
    this.ensure(6);
    const A = this.a;
    A[this.n++] = x; A[this.n++] = y; A[this.n++] = r; A[this.n++] = g; A[this.n++] = b; A[this.n++] = a;
  }
  v7(x: number, y: number, s: number, r: number, g: number, b: number, a: number) {
    this.ensure(7);
    const A = this.a;
    A[this.n++] = x; A[this.n++] = y; A[this.n++] = s; A[this.n++] = r; A[this.n++] = g; A[this.n++] = b; A[this.n++] = a;
  }
  view() {
    return this.a.subarray(0, this.n);
  }
}
