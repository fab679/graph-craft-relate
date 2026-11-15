/** OPFS runner: durable per-project graphs, proxied to a dedicated worker. */
import { parseEnvelope, type CypherResult, type CypherRunner } from "./types";

type Reply = { id: number; ok: boolean; text?: string; texts?: string[]; error?: string };

export class OpfsRunner implements CypherRunner {
  readonly label: string;
  private worker: Worker;
  private seq = 0;
  private pending = new Map<number, { ok: (v: Reply) => void; bad: (e: Error) => void }>();
  private ready: Promise<void>;

  constructor(name: string) {
    this.label = `relate in-browser (${name})`;
    this.worker = new Worker(new URL("./opfs.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<Reply>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      if (e.data.ok) p.ok(e.data);
      else p.bad(new Error(e.data.error ?? "OPFS worker failed"));
    };
    this.worker.onerror = (e) => {
      for (const [, p] of this.pending) p.bad(new Error(`OPFS worker error: ${e.message}`));
      this.pending.clear();
    };
    this.ready = this.call({ kind: "open", name }).then(() => {});
  }

  private call(msg: object): Promise<Reply> {
    const id = ++this.seq;
    return new Promise<Reply>((ok, bad) => {
      this.pending.set(id, { ok, bad });
      this.worker.postMessage({ id, ...msg });
    });
  }

  async run(statement: string, params?: Record<string, unknown>): Promise<CypherResult> {
    await this.ready;
    const r = await this.call({ kind: "run", statement, params: params ? JSON.stringify(params) : null });
    return parseEnvelope(r.text!);
  }

  async runScript(script: string): Promise<void> {
    await this.ready;
    const r = await this.call({ kind: "script", script });
    for (const text of r.texts ?? []) parseEnvelope(text);
  }

  close(): void {
    this.worker.terminate();
  }
}
