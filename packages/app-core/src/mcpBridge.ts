/**
 * Lightweight in-browser bridge for external MCP/agent controllers.
 * Listens for command messages and invokes window.__graphCraftCommands.
 *
 * Protocol (request): { source: "graph-craft-mcp", id: string, cmd: string, args?: any }
 * Protocol (response): { source: "graph-craft-canvas", id: string, ok: boolean, result?: any, error?: string }
 */
import type { CanvasCommands } from "./canvasCommands";

export function startCanvasMcpBridge(getCmds: () => Partial<CanvasCommands> | undefined) {
  if (typeof window === "undefined") return () => {};
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("graph-craft-canvas") : null;

  const handle = async (data: any, reply: (msg: any) => void) => {
    if (!data || data.source !== "graph-craft-mcp" || !data.id || !data.cmd) return;
    const cmds = getCmds();
    if (!cmds) return reply({ source: "graph-craft-canvas", id: data.id, ok: false, error: "Canvas commands not ready" });
    try {
      const fn = (cmds as any)[data.cmd];
      if (typeof fn !== "function") throw new Error(`Unknown command: ${data.cmd}`);
      const result = await fn(data.args);
      reply({ source: "graph-craft-canvas", id: data.id, ok: true, result });
    } catch (e) {
      reply({ source: "graph-craft-canvas", id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  };

  // Same-origin only: a foreign page must not drive the logged-in canvas.
  const onMsg = (ev: MessageEvent) => {
    if (ev.origin !== location.origin) return;
    void handle(ev.data, (m) => {
      try { (ev.source as Window | null)?.postMessage(m, ev.origin); } catch { /* frame gone */ }
      bc?.postMessage(m);
    });
  };
  const onBc = (ev: MessageEvent) => { void handle(ev.data, (m) => bc?.postMessage(m)); };
  window.addEventListener("message", onMsg);
  bc?.addEventListener("message", onBc);
  return () => { window.removeEventListener("message", onMsg); bc?.removeEventListener("message", onBc); bc?.close(); };
}
