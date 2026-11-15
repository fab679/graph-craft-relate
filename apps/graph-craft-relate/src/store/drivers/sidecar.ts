/**
 * Desktop sidecar driver: spawns the bundled `relate serve` per open file
 * project and talks to it through the existing HttpRunner. Dormant in
 * browsers (constructed only for file targets under Tauri).
 */
import { invoke } from "@tauri-apps/api/core";
import { Command, type Child } from "@tauri-apps/plugin-shell";
import { exists } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import { HttpRunner } from "./http";
import { getDbCredential } from "../../system/current";
import {
  buildServeArgs, serveEnv, sidecarHttpBase, sidecarMcpUrl,
  type ServePorts,
} from "./sidecar-cmd";
import type { CypherResult, CypherRunner } from "./types";

export interface SidecarInfo {
  storePath: string;
  httpPort: number;
  mcpPort: number;
  mcpUrl: string;
  pid: number;
  /** Loopback Basic credential (per-run random; shown for agent setup). */
  auth: { user: string; pass: string };
}

const READY_TIMEOUT_MS = 10000;
const START_ATTEMPTS = 3;

/** Persisted sidecar PIDs let a later run kill processes orphaned by a
 * crash, reload, or hot-reload (the plugin child handle is then gone). */
const SIDECAR_KEY = "gcr-sidecar:";

function storedPid(store: string): number | null {
  try {
    const v = Number(localStorage.getItem(SIDECAR_KEY + store));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function rememberPid(store: string, pid: number): void {
  try {
    if (pid > 0) localStorage.setItem(SIDECAR_KEY + store, String(pid));
  } catch {
    /* storage unavailable */
  }
}

function forgetPid(store: string): void {
  try {
    localStorage.removeItem(SIDECAR_KEY + store);
  } catch {
    /* storage unavailable */
  }
}

/** Kill a sidecar recorded for this store (idempotent; gone = fine). */
export async function killStaleSidecar(store: string): Promise<void> {
  const pid = storedPid(store);
  if (!pid) return;
  await invoke("kill_sidecar", { pid, store }).catch(() => {});
  forgetPid(store);
}

/** Boot-time sweep: terminate sidecars left behind by a previous app run. */
export async function cleanupStaleSidecars(): Promise<void> {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SIDECAR_KEY)) keys.push(k);
    }
    for (const k of keys) await killStaleSidecar(k.slice(SIDECAR_KEY.length));
  } catch {
    /* storage unavailable */
  }
}

export class SidecarRunner implements CypherRunner {
  readonly label: string;
  readonly storePath: string;
  private child: Child | null = null;
  private http: HttpRunner | null = null;
  private infoVal: SidecarInfo | null = null;
  private starting: Promise<void> | null = null;

  constructor(storePath: string) {
    this.storePath = storePath;
    this.label = `relate sidecar (${storePath})`;
  }

  /** Live sidecar details once started; null before first query. */
  info(): SidecarInfo | null {
    return this.infoVal;
  }

  async run(statement: string, params?: Record<string, unknown>): Promise<CypherResult> {
    await this.ensureStarted();
    return this.http!.run(statement, params);
  }

  async runScript(script: string): Promise<void> {
    await this.ensureStarted();
    return this.http!.runScript(script);
  }

  async close(): Promise<void> {
    this.starting = null;
    const c = this.child;
    const info = this.infoVal;
    const store = info?.storePath ?? this.storePath;
    this.child = null;
    this.http = null;
    this.infoVal = null;
    // PID kill first: the plugin handle can be lost across reloads.
    const pid = info?.pid ?? storedPid(store) ?? 0;
    if (pid) await invoke("kill_sidecar", { pid, store }).catch(() => {});
    if (c) await c.kill().catch(() => {});
    forgetPid(store);
  }

  private ensureStarted(): Promise<void> {
    if (this.http) return Promise.resolve();
    if (!this.starting) this.starting = this.start();
    return this.starting;
  }

  private async start(): Promise<void> {
    const auth = await getDbCredential();
    const store = this.storePath.toLowerCase().endsWith(".rl")
      ? this.storePath
      : await resolveStoreDir(this.storePath);
    // A previous run (or a hot reload) may still hold this store open.
    await killStaleSidecar(store);
    let lastError = "unknown error";
    const validPort = (n: unknown): n is number =>
      typeof n === "number" && Number.isInteger(n) && n > 0 && n < 65536;
    for (let attempt = 1; attempt <= START_ATTEMPTS; attempt++) {
      let spawned: Child | null = null;
      const stderr: string[] = [];
      try {
        const [http, mcp] = await invoke<[number, number]>("free_local_ports");
        if (!validPort(http) || !validPort(mcp) || http === mcp) {
          throw new Error(`invalid sidecar ports (${String(http)}, ${String(mcp)})`);
        }
        const ports: ServePorts = { http, mcp };
        const args = buildServeArgs(store, ports);
        const cmd = Command.sidecar("binaries/relate", args, {
          env: serveEnv(auth),
        });
        let exited = false;
        cmd.on("close", () => { exited = true; });
        cmd.stderr.on("data", (line) => {
          stderr.push(String(line));
          if (stderr.length > 12) stderr.shift();
        });
        const child = await cmd.spawn();
        spawned = child;
        await this.waitReady(ports, () => !exited);
        this.child = child;
        this.http = new HttpRunner(sidecarHttpBase(ports, auth));
        this.infoVal = {
          storePath: store,
          httpPort: ports.http,
          mcpPort: ports.mcp,
          mcpUrl: sidecarMcpUrl(ports),
          pid: child.pid ?? 0,
          auth: { ...auth },
        };
        rememberPid(store, this.infoVal.pid);
        if (typeof window !== "undefined") {
          window.addEventListener("beforeunload", () => this.close(), { once: true });
        }
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const detail = stderr.join("").trim();
        // `serve` writes the real reason (e.g. "storage locked") to stderr;
        // surface it instead of only the readiness timeout.
        lastError = detail ? `${msg} — ${detail}` : msg;
        // A sidecar that failed readiness must not linger and hold the store.
        if (spawned?.pid) await invoke("kill_sidecar", { pid: spawned.pid, store }).catch(() => {});
        if (spawned) await spawned.kill().catch(() => {});
      }
    }
    this.starting = null;
    throw new Error(`Could not start relate for ${this.storePath}: ${lastError}`);
  }

  /** The public GET / discovery document answers once serve is up. */
  private async waitReady(ports: ServePorts, alive: () => boolean = () => true): Promise<void> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    for (;;) {
      if (!alive()) throw new Error(`relate serve exited before answering on :${ports.http}`);
      try {
        const r = await fetch(`http://127.0.0.1:${ports.http}/`);
        if (r.ok) return;
      } catch {
        /* not up yet */
      }
      if (Date.now() > deadline) throw new Error(`serve did not answer on :${ports.http} in time`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }
}

/** One-shot sidecar call (`clone`/`info`/`query`: Slice 4 project ops). */
export async function runSidecar(
  args: string[],
  env?: Record<string, string>,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const cmd = Command.sidecar("binaries/relate", args, {
    env: { RELATE_TELEMETRY: "0", DO_NOT_TRACK: "1", ...(env ?? {}) },
  });
  const out = await cmd.execute();
  return { code: out.code ?? 1, stdout: out.stdout, stderr: out.stderr };
}

/** Clone a store dir⇄dir or dir⇄`.rl` (throws with the CLI's stderr). */
export async function cloneStore(src: string, dst: string): Promise<void> {
  const r = await runSidecar(["clone", src, dst]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `clone failed (${r.code})`);
}

/**
 * Store dir for a project dir: `<project>/graph`, falling back to the
 * project dir itself when it already holds a store (early testing).
 */
export async function resolveStoreDir(projectDir: string): Promise<string> {
  const nested = await join(projectDir, "graph");
  if (await exists(nested)) return nested;
  if (await exists(await join(projectDir, "manifest.json"))) return projectDir;
  return nested;
}
