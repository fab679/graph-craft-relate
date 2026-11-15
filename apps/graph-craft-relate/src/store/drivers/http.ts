/** Shared `relate serve` over the HTTP Query API v2 (Neo4j statement endpoint). */
import { parseHttpBody, splitScript, type CypherResult, type CypherRunner } from "./types";

export class HttpRunner implements CypherRunner {
  readonly label: string;
  private base: string;
  private auth: string | null;

  /**
   * @param base endpoint root: a same-origin proxy path ("/relate") or an
   *   absolute URL, optionally with userinfo for Basic auth
   *   ("http://relate:TOKEN@host:7474").
   */
  constructor(base: string) {
    let user = "", pass = "";
    let root = base.replace(/\/$/, "");
    const m = root.match(/^(https?:\/\/)([^@/]+)@(.+)$/);
    if (m) {
      const [u, pw] = m[2].split(":");
      user = decodeURIComponent(u ?? "");
      pass = decodeURIComponent(pw ?? "");
      root = `${m[1]}${m[3]}`;
    }
    this.base = root;
    this.label = `relate server (${root})`;
    this.auth = user ? `Basic ${btoa(`${user}:${pass}`)}` : null;
  }

  async run(statement: string, params?: Record<string, unknown>): Promise<CypherResult> {
    const r = await fetch(`${this.base}/db/neo4j/query/v2`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(this.auth ? { Authorization: this.auth } : {}) },
      body: JSON.stringify({ statement, parameters: params ?? {} }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = Array.isArray(j?.errors) && j.errors.length ? String(j.errors[0]?.message ?? j.errors[0]) : `Request failed (${r.status})`;
      throw new Error(msg);
    }
    return parseHttpBody(j);
  }

  async runScript(script: string): Promise<void> {
    for (const statement of splitScript(script)) await this.run(statement);
  }
}
