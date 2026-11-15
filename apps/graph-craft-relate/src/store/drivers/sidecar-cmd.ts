/**
 * Pure sidecar helpers (no Tauri imports): target parsing, arg building,
 * URLs. Node-runnable for tests; the Tauri wrapper lives in sidecar.ts.
 */

/** True inside the desktop shell (false in browsers and Node). */
export const isDesktop = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/**
 * Parse a file target into a store path, or null when the target is not
 * file-shaped. Accepts absolute POSIX/Windows paths and file:// URLs.
 */
export function parseFileTarget(target: string): string | null {
  const t = target.trim();
  if (/^file:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      let p = decodeURIComponent(u.pathname);
      if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1); // file:///C:/…
      return p || null;
    } catch {
      return null;
    }
  }
  if (t.startsWith("/") || /^[A-Za-z]:[\\/]/.test(t) || t.startsWith("\\\\")) return t;
  return null;
}

/** Per-run Basic-auth credential for the sidecar (loopback-only). */
export function sidecarAuth(): { user: string; pass: string } {
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => void } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return { user: "relate", pass: [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("") };
}

export interface ServePorts { http: number; mcp: number }

/** Argv for `relate serve` (flags verified on 1.0.1, see Slice 0). The
 *  credential travels in `RELATE_AUTH` (see `serveEnv`) so it never shows up
 *  in a process listing. */
export function buildServeArgs(storePath: string, ports: ServePorts): string[] {
  return [
    "serve",
    "--database", storePath,
    "--http", String(ports.http),
    "--mcp", String(ports.mcp),
    // The release webview's origin is tauri://localhost, which relate serve
    // cannot allow via --origin (it accepts http(s) or *). Without this the
    // browser fetch is blocked by CORS and startup looks like a dead sidecar.
    // The surface is loopback-only and every request still needs auth.
    "--origin", "*",
  ];
}

/** Sidecar environment: telemetry off and the loopback Basic credential. */
export function serveEnv(auth: { user: string; pass: string }): Record<string, string> {
  return {
    RELATE_TELEMETRY: "0",
    DO_NOT_TRACK: "1",
    RELATE_AUTH: `${auth.user}:${auth.pass}`,
  };
}

/** HTTP Query API v2 base with userinfo auth (HttpRunner parses it). */
export const sidecarHttpBase = (ports: ServePorts, auth: { user: string; pass: string }): string =>
  `http://${auth.user}:${auth.pass}@127.0.0.1:${ports.http}`;

/** Native database-MCP endpoint (streamable HTTP, same credential). */
export const sidecarMcpUrl = (ports: ServePorts): string =>
  `http://127.0.0.1:${ports.mcp}`;

/** One-shot argv builders (Slice 4 project ops use these via execute()). */
export const buildCloneArgs = (src: string, dst: string): string[] => ["clone", src, dst];
export const buildInfoArgs = (storePath: string): string[] => ["info", "--database", storePath, "--json"];
export const buildQueryArgs = (storePath: string, statement: string): string[] =>
  ["query", "--database", storePath, "--json", statement];
