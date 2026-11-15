/** Durable OPFS database. Must run in a dedicated worker (FileSystemSyncAccessHandle). */
import init, { RelateDb } from "@relate/relate-wasm";

let db: RelateDb | null = null;

type Req = { id: number; kind: "open" | "run" | "script"; name?: string; statement?: string; params?: string | null; script?: string };

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, kind } = e.data;
  const post = (m: object) => (self as unknown as { postMessage(m: object): void }).postMessage({ id, ...m });
  try {
    if (kind === "open") {
      await init();
      db = await RelateDb.open(`opfs://${e.data.name}`);
      post({ ok: true });
      return;
    }
    if (!db) throw new Error("database not open");
    if (kind === "run") post({ ok: true, text: db.execute(e.data.statement!, e.data.params ?? null) });
    else if (kind === "script") post({ ok: true, texts: db.executeScript(e.data.script!, null) });
  } catch (err) {
    post({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
