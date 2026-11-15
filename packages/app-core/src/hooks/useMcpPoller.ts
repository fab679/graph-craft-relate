/**
 * Desktop canvas-MCP poller: dequeues agent commands from the Rust
 * loopback bridge, executes them through window.__graphCraftCommands
 * (the same handlers human clicks use), posts results back, and
 * heartbeats canvas snapshots for the dirty-board protocol.
 *
 * Core defines the transport interface only; each craft's shell injects
 * the implementation (Tauri invoke). No transport = poller idles.
 */
import { useEffect, useRef } from "react";

export interface McpCommand {
  id: string;
  cmd: string;
  args?: unknown;
  base_rev?: string | null;
}

export interface McpTransport {
  poll(): Promise<McpCommand[]>;
  result(id: string, body: { ok: boolean; result?: unknown; error?: string }): Promise<void>;
  patch(p: Record<string, unknown>): Promise<void>;
  info(): Promise<{ port: number; token: string }>;
}

export type BoardKind = "canvas" | "projects" | "data" | "settings" | "auth";

export interface CanvasSnapshot {
  /** Which board the app shows; canvas fields zero out off-canvas. */
  board: BoardKind;
  /** Location hash ("" = canvas root). */
  route: string;
  selection: string[];
  view: unknown;
  dirty: number;
  project: string;
  projectLabel: string;
  sceneNodes: number;
  sceneEdges: number;
  /** Live analysis summary (canvas board only). */
  analysis?: { kind: string; running: boolean; info: string; resultKind: string | null; hasResult: boolean; groupCount: number } | null;
  perspectives?: number;
  groups?: number;
  layout?: string;
  hiddenTypes?: string[];
  hiddenRel?: string[];
  theme?: string;
}

/** Commands that belong to the app shell (they work on every board). */
const PROJECT_COMMANDS = new Set([
  "listProjects", "getProjectInfo", "openProject", "createProject",
  "renameProject", "duplicateProject", "deleteProject", "neo4jImport",
  // Navigation is registered by App, not Explorer: it must work from any board.
  "navigate",
]);

/** Revision of the canvas state agents base mutating calls on. */
export function snapshotRev(s: Pick<CanvasSnapshot,
  "selection" | "view" | "project" | "dirty" | "sceneNodes" | "sceneEdges"
  | "layout" | "hiddenTypes" | "hiddenRel" | "groups" | "perspectives" | "analysis">): string {
  const str = JSON.stringify([
    s.project, s.selection, s.view, s.dirty, s.sceneNodes, s.sceneEdges,
    s.layout, s.hiddenTypes, s.hiddenRel, s.groups, s.perspectives,
    s.analysis?.kind, s.analysis?.running, s.analysis?.resultKind,
  ]);
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return String(h);
}

function revOf(s: CanvasSnapshot): string {
  return snapshotRev(s);
}

export function useMcpPoller(
  transport: McpTransport | undefined,
  getState: () => CanvasSnapshot,
): void {
  const stateRef = useRef(getState);
  stateRef.current = getState;
  useEffect(() => {
    if (!transport) return;
    let alive = true;
    let tick = 0;
    let inFlight = false;
    const snap = (): CanvasSnapshot => {
      try {
        return stateRef.current();
      } catch {
        return { board: "canvas", route: "", selection: [], view: null, dirty: 0, project: "", projectLabel: "", sceneNodes: 0, sceneEdges: 0 };
      }
    };
    const loop = async () => {
      // Keep draining while the window is hidden: agents drive a canvas the
      // human may not be looking at. The bridge queue must never stall.
      // Single-flight: a slow command must not overlap the next poll.
      if (!alive || inFlight) return;
      inFlight = true;
      tick++;
      try {
        const cmds = await transport.poll();
        for (const c of cmds) {
          if (!alive) return;
          const s = snap();
          if (c.base_rev != null && c.base_rev !== revOf(s)) {
            await transport.result(c.id, { ok: false, error: "dirty_board", result: s }).catch(() => {});
            continue;
          }
          if (s.board !== "canvas" && !PROJECT_COMMANDS.has(c.cmd)) {
            await transport.result(c.id, { ok: false, error: "canvas_not_ready", result: s }).catch(() => {});
            continue;
          }
          try {
            const fn = (window.__graphCraftCommands as Record<string, unknown> | undefined)?.[c.cmd];
            if (typeof fn !== "function") throw new Error(`Unknown command: ${c.cmd}`);
            let result = await (fn as (a: unknown) => unknown)(c.args);
            if (typeof Blob !== "undefined" && result instanceof Blob) {
              result = await new Promise((ok, bad) => {
                const fr = new FileReader();
                fr.onload = () => ok(fr.result as string);
                fr.onerror = () => bad(fr.error);
                fr.readAsDataURL(result as Blob);
              });
            }
            await transport.result(c.id, { ok: true, result: result ?? null }).catch(() => {});
          } catch (e) {
            await transport.result(c.id, { ok: false, error: e instanceof Error ? e.message : String(e) }).catch(() => {});
          }
        }
        if (tick % 2 === 0 || cmds.length) {
          const s = snap();
          await transport.patch({ ...s, rev: revOf(s), at: Date.now() }).catch(() => {});
        }
      } catch {
        /* bridge unreachable; retry next tick */
      } finally {
        inFlight = false;
      }
    };
    const t = setInterval(() => void loop(), 300);
    void loop();
    return () => { alive = false; clearInterval(t); };
  }, [transport]);
}
