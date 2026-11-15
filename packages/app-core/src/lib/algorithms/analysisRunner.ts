/**
 * Async analysis runner with cancellation and progress reporting.
 * Offloads supported algorithms to a Web Worker. Cancellation terminates the
 * worker so a long-running analysis cannot block future runs.
 */
import type { AnalysisRequest, AnalysisResult } from "./analysisTypes";

export type { AnalysisRequest, AnalysisResult } from "./analysisTypes";
export type AnalysisResponse = { ok: boolean; result?: AnalysisResult; error?: string; cancelled?: boolean };
export type AnalysisProgress = { phase: string; message?: string; percent?: number; elapsedMs?: number };

type Pending = { resolve: (r: AnalysisResponse) => void; onProgress?: (p: AnalysisProgress) => void };

let worker: Worker | null = null;
let seq = 1;
const pending = new Map<number, Pending>();

function ensureWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./analysis.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<any>) => {
    const msg = e.data || {};
    const p = pending.get(msg.id);
    if (!p) return;
    if (msg.type === "progress") {
      p.onProgress?.(msg.progress as AnalysisProgress);
      return;
    }
    pending.delete(msg.id);
    if (msg.ok === false && msg.error) p.resolve({ ok: false, error: msg.error });
    else p.resolve({ ok: true, result: msg.result as AnalysisResult });
  };
  w.onerror = () => {
    for (const [id, p] of pending) { pending.delete(id); p.resolve({ ok: false, error: "Analysis worker error" }); }
    worker?.terminate();
    worker = null;
  };
  worker = w;
  return w;
}

export function cancelAnalysis() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const [id, p] of pending) { pending.delete(id); p.resolve({ ok: false, cancelled: true, error: "Cancelled" }); }
}

export function runAnalysis(req: AnalysisRequest, onProgress?: (p: AnalysisProgress) => void): Promise<AnalysisResponse> {
  const id = seq++;
  return new Promise((resolve) => {
    pending.set(id, { resolve, onProgress });
    try {
      const w = ensureWorker();
      w.postMessage({ id, ...req });
    } catch (e) {
      pending.delete(id);
      resolve({ ok: false, error: e instanceof Error ? e.message : "Failed to start analysis" });
    }
  });
}


