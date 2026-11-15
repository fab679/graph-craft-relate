/// <reference lib="webworker" />
import { ForceSim } from "./force-sim";

type In =
  | { t: "init"; x: Float64Array; y: Float64Array; r: Float32Array; fixed: Uint8Array; edges: Int32Array; alpha: number; mode: "force" | "atlas" }
  | { t: "fix"; i: number; on: boolean; x: number; y: number }
  | { t: "reheat"; a: number };

const sim = new ForceSim();
let timer: ReturnType<typeof setTimeout> | null = null;

function loop() {
  timer = null;
  if (!sim.tick()) {
    post();
    return;
  }
  post();
  timer = setTimeout(loop, 16);
}
function post() {
  const out = new Float32Array(sim.n * 2);
  for (let i = 0; i < sim.n; i++) {
    out[i * 2] = sim.x[i];
    out[i * 2 + 1] = sim.y[i];
  }
  (self as unknown as Worker).postMessage({ t: "pos", p: out, alpha: sim.alpha }, [out.buffer]);
}
function kick() {
  if (!timer) timer = setTimeout(loop, 0);
}

self.onmessage = (e: MessageEvent<In>) => {
  const m = e.data;
  if (m.t === "init") {
    sim.init(m.x, m.y, m.r, m.fixed, m.edges, m.mode);
    sim.alpha = m.alpha;
    kick();
  } else if (m.t === "fix") {
    sim.fixed[m.i] = m.on ? 1 : 0;
    sim.x[m.i] = m.x;
    sim.y[m.i] = m.y;
    kick();
  } else if (m.t === "reheat") {
    sim.reheat(m.a);
    kick();
  }
};
