/**
 * Hidden system database: users, sessions, agent tokens, the project
 * registry, and per-project flags. MERGE-based, no DDL. Never served
 * over any MCP surface and never listed as a project.
 */
import type { CypherRunner } from "../store/drivers/types";

/** Escape a Cypher single-quoted string literal. */
export const esc = (s: string): string => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

export interface SystemUser {
  name: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface SystemSession {
  id: string;
  user: string;
  expiresAt: string;
}

export interface AgentToken {
  value: string;
  prefix: string;
  user: string;
  createdAt: string;
  expiresAt: string;
}

export interface RegistryRow {
  id: string;
  kind: string;
  label: string;
  detail: string;
  updatedAt: number;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export class SystemDb {
  constructor(private run: CypherRunner) {}

  private async q(statement: string): Promise<Record<string, unknown>[]> {
    return (await this.run.run(statement)).rows as Record<string, unknown>[];
  }

  async hasUsers(): Promise<boolean> {
    const rows = await this.q("MATCH (u:SysUser) RETURN 1 AS n LIMIT 1");
    return rows.length > 0;
  }

  async findUser(name: string): Promise<SystemUser | null> {
    const rows = await this.q(
      `MATCH (u:SysUser {name: ${esc(name)}}) RETURN u.salt AS salt, u.hash AS hash, u.createdAt AS createdAt`,
    );
    if (!rows.length) return null;
    return { name, salt: str(rows[0].salt), hash: str(rows[0].hash), createdAt: str(rows[0].createdAt) };
  }

  async createUser(name: string, salt: string, hash: string): Promise<void> {
    const now = new Date().toISOString();
    await this.q(
      `MERGE (u:SysUser {name: ${esc(name)}}) ` +
      `ON CREATE SET u.salt = ${esc(salt)}, u.hash = ${esc(hash)}, u.createdAt = ${esc(now)}`,
    );
  }

  async createSession(id: string, user: string, expiresAt: string): Promise<void> {
    await this.q(
      `MERGE (s:SysSession {id: ${esc(id)}}) ` +
      `SET s.user = ${esc(user)}, s.expiresAt = ${esc(expiresAt)}`,
    );
  }

  async findSession(id: string): Promise<SystemSession | null> {
    const rows = await this.q(
      `MATCH (s:SysSession {id: ${esc(id)}}) RETURN s.user AS user, s.expiresAt AS expiresAt`,
    );
    if (!rows.length) return null;
    return { id, user: str(rows[0].user), expiresAt: str(rows[0].expiresAt) };
  }

  async deleteSession(id: string): Promise<void> {
    await this.q(`MATCH (s:SysSession {id: ${esc(id)}}) DETACH DELETE s`);
  }

  async storeToken(t: AgentToken): Promise<void> {
    await this.q(
      `MERGE (t:SysToken {value: ${esc(t.value)}}) ` +
      `SET t.prefix = ${esc(t.prefix)}, t.user = ${esc(t.user)}, ` +
      `t.createdAt = ${esc(t.createdAt)}, t.expiresAt = ${esc(t.expiresAt)}`,
    );
  }

  async validTokenFor(user: string, nowIso: string): Promise<AgentToken | null> {
    const rows = await this.q(
      `MATCH (t:SysToken {user: ${esc(user)}}) WHERE t.expiresAt > ${esc(nowIso)} ` +
      `RETURN t.value AS value, t.prefix AS prefix, t.createdAt AS createdAt, t.expiresAt AS expiresAt ` +
      `ORDER BY t.expiresAt DESC LIMIT 1`,
    );
    if (!rows.length) return null;
    return {
      value: str(rows[0].value),
      prefix: str(rows[0].prefix),
      user,
      createdAt: str(rows[0].createdAt),
      expiresAt: str(rows[0].expiresAt),
    };
  }

  async deleteTokensFor(user: string): Promise<void> {
    await this.q(`MATCH (t:SysToken {user: ${esc(user)}}) DETACH DELETE t`);
  }

  async pruneExpired(nowIso: string): Promise<void> {
    await this.q(`MATCH (s:SysSession) WHERE s.expiresAt <= ${esc(nowIso)} DETACH DELETE s`);
    await this.q(`MATCH (t:SysToken) WHERE t.expiresAt <= ${esc(nowIso)} DETACH DELETE t`);
  }

  async listProjects(): Promise<RegistryRow[]> {
    const rows = await this.q(
      `MATCH (p:SysProject) RETURN p.id AS id, p.kind AS kind, p.label AS label, ` +
      `p.detail AS detail, p.updatedAt AS updatedAt ORDER BY p.updatedAt DESC`,
    );
    return rows.map((r) => ({
      id: str(r.id),
      kind: str(r.kind),
      label: str(r.label),
      detail: str(r.detail),
      updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : 0,
    }));
  }

  async upsertProject(e: RegistryRow): Promise<void> {
    await this.q(
      `MERGE (p:SysProject {id: ${esc(e.id)}}) ` +
      `SET p.kind = ${esc(e.kind)}, p.label = ${esc(e.label)}, p.detail = ${esc(e.detail)}, ` +
      `p.updatedAt = ${Number.isFinite(e.updatedAt) ? e.updatedAt : Date.now()}`,
    );
  }

  async removeProject(id: string): Promise<void> {
    await this.q(`MATCH (p:SysProject {id: ${esc(id)}}) DETACH DELETE p`);
    await this.q(`MATCH (f:SysFlag {target: ${esc(id)}}) DETACH DELETE f`);
  }

  async setFlag(target: string, key: string): Promise<void> {
    await this.q(`MERGE (:SysFlag {target: ${esc(target)}, key: ${esc(key)}})`);
  }

  async hasFlag(target: string, key: string): Promise<boolean> {
    const rows = await this.q(
      `MATCH (f:SysFlag {target: ${esc(target)}, key: ${esc(key)}}) RETURN 1 AS n LIMIT 1`,
    );
    return rows.length > 0;
  }

  async clearFlags(target: string): Promise<void> {
    await this.q(`MATCH (f:SysFlag {target: ${esc(target)}}) DETACH DELETE f`);
  }

  async getMeta(key: string): Promise<string | null> {
    const rows = await this.q(`MATCH (m:SysMeta {key: ${esc(key)}}) RETURN m.value AS value`);
    return rows.length ? str(rows[0].value) : null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.q(`MERGE (m:SysMeta {key: ${esc(key)}}) SET m.value = ${esc(value)}`);
  }
}
