/**
 * Bridge discovery: read the `<app-data>/canvas-mcp.json` the desktop
 * shell publishes (`{port, token, pid, version}`), rejecting stale files
 * whose process is gone.
 */
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface BridgeRef {
  port: number;
  token: string;
  pid: number;
}

export function bridgeFile(appId: string, override?: string): string {
  if (override) return override;
  const home = homedir();
  if (process.platform === "darwin") {
    return join(home, "Library", "Application Support", appId, "canvas-mcp.json");
  }
  if (process.platform === "win32") {
    const base = process.env.APPDATA || join(home, "AppData", "Roaming");
    return join(base, appId, "canvas-mcp.json");
  }
  const base = process.env.XDG_DATA_HOME || join(home, ".local", "share");
  return join(base, appId, "canvas-mcp.json");
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: unknown) {
    // ESRCH = gone; EPERM = alive but foreign.
    return (e as { code?: string }).code === "EPERM";
  }
}

export function readBridge(appId: string, override?: string): BridgeRef {
  const file = bridgeFile(appId, override);
  if (!existsSync(file)) {
    throw new Error(`Bridge file not found (${file}): is the desktop app running?`);
  }
  let j: { port?: unknown; token?: unknown; pid?: unknown };
  try {
    j = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(`Bridge file unreadable (${file})`);
  }
  if (typeof j.port !== "number" || typeof j.token !== "string" || !j.token) {
    throw new Error(`Bridge file malformed (${file})`);
  }
  if (typeof j.pid === "number" && !alive(j.pid)) {
    try { unlinkSync(file); } catch { /* best effort */ }
    throw new Error("Desktop app is not running; start Graph Craft Relate (stale bridge file removed)");
  }
  return { port: j.port, token: j.token, pid: typeof j.pid === "number" ? j.pid : 0 };
}
