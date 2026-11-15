/**
 * HTTP client for the Rust loopback bridge: POST /cmd, GET /result?id=,
 * GET /patch. Re-reads the bridge file per call so app restarts heal.
 * Every request is bounded; a 401 re-reads the file once (the app may have
 * rotated its token between discovery and the call).
 */
import { readBridge, type BridgeRef } from "./bridge-file.js";

export interface BridgeCallOpts {
  appId: string;
  bridgeFile?: string;
  /** ms to wait for a command result (bridge long-polls 10s) */
  timeoutMs?: number;
}

export interface CmdResult {
  ok: boolean;
  result?: unknown;
  error?: string;
}

async function req(ref: BridgeRef, path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`http://127.0.0.1:${ref.port}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${ref.token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    if (r.status === 401) throw new Error("Bridge rejected the token (app restarted? retrying heals)");
    return r;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("Command timed out (canvas did not answer in time)");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

let seq = 0;

export async function callCmd(o: BridgeCallOpts, cmd: string, args?: unknown, baseRev?: string): Promise<CmdResult> {
  const id = `mcp-${Date.now().toString(36)}-${++seq}`;
  const body: Record<string, unknown> = { id, cmd };
  if (args !== undefined) body.args = args;
  if (baseRev !== undefined) body.base_rev = baseRev;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ref = readBridge(o.appId, o.bridgeFile);
      const posted = await req(ref, "/cmd", { method: "POST", body: JSON.stringify(body) }, o.timeoutMs ?? 12000);
      if (!posted.ok) throw new Error(`Bridge refused the command (${posted.status})`);
      const r = await req(ref, `/result?id=${encodeURIComponent(id)}`, {}, o.timeoutMs ?? 12000);
      return (await r.json()) as CmdResult;
    } catch (e) {
      if (attempt === 0 && /rejected the token/.test((e as Error).message)) continue;
      throw e;
    }
  }
  throw new Error("Bridge rejected the token");
}

export async function getPatch(o: BridgeCallOpts): Promise<unknown> {
  const ref = readBridge(o.appId, o.bridgeFile);
  const r = await req(ref, "/patch", {}, o.timeoutMs ?? 12000);
  if (!r.ok) throw new Error(`Bridge patch failed (${r.status})`);
  return r.json();
}

export { bridgeFile } from "./bridge-file.js";
