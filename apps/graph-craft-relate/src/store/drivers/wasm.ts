/** In-browser Relate via WebAssembly (:memory:, page thread, zero server). */
import type { RelateDb } from "@relate/relate-wasm";
import { parseEnvelope, type CypherResult, type CypherRunner } from "./types";

export class WasmRunner implements CypherRunner {
  readonly label = "relate in-browser (memory)";
  private db: Promise<RelateDb>;

  constructor() {
    this.db = (async () => {
      const mod = await import("@relate/relate-wasm");
      await mod.default();
      return new mod.RelateDb();
    })();
  }

  async run(statement: string, params?: Record<string, unknown>): Promise<CypherResult> {
    const db = await this.db;
    return parseEnvelope(db.execute(statement, params ? JSON.stringify(params) : null));
  }

  async runScript(script: string): Promise<void> {
    const db = await this.db;
    for (const text of db.executeScript(script, null)) parseEnvelope(text);
  }
}
