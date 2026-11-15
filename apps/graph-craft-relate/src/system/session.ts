/**
 * Login session: account create/login/logout over the system DB, the
 * cached session, and the per-user agent token (1-month expiry) that
 * authenticates MCP surfaces. The app sets the active session at boot;
 * the sidecar reads its DB credential from it (never the reverse).
 */
import { hashPassword, randomToken, verifyPassword } from "./crypto";
import type { SystemDb } from "./db";

export const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface SessionInfo {
  user: string;
  agentToken: string;
  agentPrefix: string;
  agentExpiresAt: string;
}

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;

export class Session {
  private info: SessionInfo | null = null;
  private db: SystemDb;
  private pointer: { get(): string | null; set(id: string | null): void };

  constructor(db: SystemDb, pointer: { get(): string | null; set(id: string | null): void }) {
    this.db = db;
    this.pointer = pointer;
  }

  /** Sync cache (null until boot/login completes). */
  current(): SessionInfo | null {
    return this.info;
  }

  async boot(): Promise<SessionInfo | null> {
    const id = this.pointer.get();
    if (!id) return null;
    const s = await this.db.findSession(id).catch(() => null);
    if (!s || Date.parse(s.expiresAt) <= Date.now()) {
      if (s) await this.db.deleteSession(id).catch(() => {});
      this.pointer.set(null);
      return null;
    }
    const token = await this.ensureAgentToken(s.user);
    this.info = { user: s.user, agentToken: token.value, agentPrefix: token.prefix, agentExpiresAt: token.expiresAt };
    return this.info;
  }

  async createAccount(name: string, password: string): Promise<SessionInfo> {
    const clean = name.trim();
    if (!NAME_RE.test(clean)) throw new Error("Names use letters, numbers, spaces, _ and -, up to 32 characters.");
    if (password.length < 8) throw new Error("Passwords need at least 8 characters.");
    if (await this.db.findUser(clean)) throw new Error("That name is taken.");
    const { salt, hash } = await hashPassword(password);
    await this.db.createUser(clean, salt, hash);
    return this.start(clean);
  }

  async login(name: string, password: string): Promise<SessionInfo> {
    const clean = name.trim();
    const u = clean ? await this.db.findUser(clean).catch(() => null) : null;
    if (!u || !(await verifyPassword(password, u.salt, u.hash))) {
      throw new Error("Wrong name or password.");
    }
    return this.start(u.name);
  }

  async logout(): Promise<void> {
    const id = this.pointer.get();
    const user = this.info?.user;
    this.info = null;
    this.pointer.set(null);
    if (id) await this.db.deleteSession(id).catch(() => {});
    if (user) await this.db.deleteTokensFor(user).catch(() => {});
  }

  private async start(user: string): Promise<SessionInfo> {
    const id = randomToken(24);
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();
    await this.db.createSession(id, user, expiresAt);
    await this.db.pruneExpired(new Date().toISOString()).catch(() => {});
    this.pointer.set(id);
    const token = await this.ensureAgentToken(user);
    this.info = { user, agentToken: token.value, agentPrefix: token.prefix, agentExpiresAt: token.expiresAt };
    return this.info;
  }

  private async ensureAgentToken(user: string) {
    const now = new Date().toISOString();
    const existing = await this.db.validTokenFor(user, now).catch(() => null);
    if (existing) return existing;
    const value = `gc_${randomToken(32)}`;
    const token = {
      value,
      prefix: value.slice(0, 11),
      user,
      createdAt: now,
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
    };
    await this.db.storeToken(token);
    return token;
  }
}
