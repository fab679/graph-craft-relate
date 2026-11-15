/** One-shot CLI runner: `relate query` per statement (system DB on desktop). */
import { runSidecar } from "./sidecar";
import { parseCliJson, splitScript, type CypherResult, type CypherRunner } from "./types";

export class CliRunner implements CypherRunner {
  readonly label: string;
  private storePath: string;
  /** One-shot queries open/close the store; serialize so they cannot race. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(storePath: string) {
    this.storePath = storePath;
    this.label = `relate cli (${storePath})`;
  }

  async run(statement: string): Promise<CypherResult> {
    const job = this.tail.then(() => this.runOnce(statement));
    this.tail = job.catch(() => {});
    return job;
  }

  private async runOnce(statement: string): Promise<CypherResult> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await runSidecar(["query", "--database", this.storePath, "--json", statement]);
      if (out.code === 0) return parseCliJson(out.stdout);
      const first = out.stderr.split("\n").map((l) => l.trim()).find((l) => l && !l.includes("telemetry")) || "";
      // A previous one-shot (or another app instance) can hold the writer
      // briefly; one short retry avoids a spurious failure.
      if (attempt === 0 && /storage locked|locked by another/i.test(first)) {
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      throw new Error(first || `Query failed (${out.code})`);
    }
    throw new Error("Query failed");
  }

  async runScript(script: string): Promise<void> {
    for (const statement of splitScript(script)) await this.run(statement);
  }
}
