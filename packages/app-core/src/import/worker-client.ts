/** Main-thread client for the import worker (id-correlated RPC). */
import type { EntityModel, ImportModel, InferenceResult, PreviewCounts, RelModel, TableProfile } from "./types";

type Reply = { id: number; ok: boolean; error?: string } & Record<string, any>;

export class ImportWorkerClient {
  private worker: Worker;
  private seq = 0;
  private pending = new Map<number, { ok: (v: Reply) => void; bad: (e: Error) => void }>();

  constructor() {
    this.worker = new Worker(new URL("./import.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<Reply>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      if (e.data.ok) p.ok(e.data);
      else p.bad(new Error(e.data.error ?? "import worker failed"));
    };
    this.worker.onerror = (e) => {
      for (const [, p] of this.pending) p.bad(new Error(`import worker error: ${e.message}`));
      this.pending.clear();
    };
  }

  private call(msg: object): Promise<Reply> {
    const id = ++this.seq;
    return new Promise<Reply>((ok, bad) => {
      this.pending.set(id, { ok, bad });
      this.worker.postMessage({ id, ...msg });
    });
  }

  attach(sourceId: string, name: string, file: File): Promise<{ format: string; rows: number; truncated: boolean }> {
    return this.call({ kind: "attach", sourceId, name, file }).then((r) => ({ format: r.format, rows: r.rows, truncated: r.truncated }));
  }
  profile(sourceId: string): Promise<TableProfile> {
    return this.call({ kind: "profile", sourceId }).then((r) => r.profile as TableProfile);
  }
  infer(names: [string, string][]): Promise<InferenceResult> {
    return this.call({ kind: "infer", names }).then((r) => ({ model: r.model, joins: r.joins, questions: r.questions }));
  }
  counts(model: ImportModel): Promise<PreviewCounts> {
    return this.call({ kind: "counts", model }).then((r) => r.counts as PreviewCounts);
  }
  rows(entity: EntityModel, model: ImportModel, offset: number, limit: number): Promise<{ rows: Record<string, unknown>[]; total: number; done: boolean }> {
    return this.call({ kind: "rows", entity, model, offset, limit }).then((r) => ({ rows: r.rows, total: r.total, done: r.done }));
  }
  pairs(rel: RelModel, model: ImportModel, offset: number, limit: number): Promise<{ pairs: { fromKey: unknown; toKey: unknown; props: Record<string, unknown> }[]; total: number; done: boolean }> {
    return this.call({ kind: "pairs", rel, model, offset, limit }).then((r) => ({ pairs: r.pairs, total: r.total, done: r.done }));
  }
  release(sourceId: string): Promise<void> {
    return this.call({ kind: "release", sourceId }).then(() => {});
  }
  terminate(): void {
    this.worker.terminate();
  }
}
