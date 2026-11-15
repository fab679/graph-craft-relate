/**
 * Desktop canvas-MCP transport: the core poller interface over Tauri
 * invoke, hitting the Rust loopback bridge commands. Imported only by
 * the desktop-capable entry; browsers never construct it.
 */
import { invoke } from "@tauri-apps/api/core";
import type { McpCommand, McpTransport } from "@graph-craft/core";

export const tauriMcpTransport: McpTransport = {
  poll: () => invoke<McpCommand[]>("mcp_poll"),
  result: (id, body) => invoke("mcp_result", { id, result: body }).then(() => {}),
  patch: (p) => invoke("mcp_patch", { patch: p }).then(() => {}),
  info: () => invoke<{ port: number; token: string }>("mcp_info"),
};
