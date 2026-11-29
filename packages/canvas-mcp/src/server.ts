/**
 * Canvas MCP server: stdio tools over the desktop loopback bridge.
 * One implementation serves both crafts (it drives the canvas, never
 * the database). The app session is always live while the app runs, so
 * project commands work on every board; canvas commands need the canvas
 * board and fail fast with a typed error otherwise.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { callCmd, getPatch, type BridgeCallOpts } from "./bridge-client.js";
import { TOOLS, type ToolDef, type ToolName } from "./tools.js";

export interface ServerOpts extends BridgeCallOpts {
  name?: string;
  /** reader hides write tools; editor exposes the full surface. */
  scope?: "read" | "editor";
}

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
type Result = { content: Content[]; isError?: true };

function textResult(value: unknown): Result {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] };
}

/** Typed error envelope: agents branch on `error`, humans read `message`. */
function errorResult(message: string, details: Record<string, unknown> = {}): Result {
  const i = message.indexOf(":");
  // Bare poller codes ("canvas_not_ready", "dirty_board") are already typed.
  const bare = /^[a-z][a-z0-9_]*$/.test(message);
  const code = i > 0 ? message.slice(0, i).trim() : bare ? message : "command_failed";
  const text = i > 0 ? message.slice(i + 1).trim() : message;
  return { content: [{ type: "text", text: JSON.stringify({ error: code, message: text, ...details }) }], isError: true };
}

function bridgeError(e: unknown): Result {
  const message = e instanceof Error ? e.message : String(e);
  // Already-typed errors thrown by the app/validator pass through.
  if (/^[a-z][a-z0-9_]*:/.test(message) || /^[a-z][a-z0-9_]*$/.test(message)) return errorResult(message);
  if (/timed out/i.test(message)) return errorResult("timeout: the canvas did not answer in time");
  if (/bridge file not found|Desktop app not running|Bridge rejected the token|bridge file/i.test(message)) {
    return errorResult(`bridge_unavailable: ${message}`);
  }
  return errorResult(`command_failed: ${message}`);
}

type Row = { id: unknown; label: unknown; kind?: unknown };

async function listProjects(opts: BridgeCallOpts): Promise<Row[]> {
  const out = await callCmd(opts, "listProjects", { limit: 1000, offset: 0 });
  if (!out.ok) throw new Error(out.error ?? "list_projects failed");
  return Array.isArray(out.result) ? out.result as Row[] : [];
}

/** Project ids are only valid when the registry knows them. */
async function requireProject(opts: BridgeCallOpts, id: string): Promise<Row> {
  const hit = (await listProjects(opts)).find((r) => r.id === id);
  if (!hit) throw new Error(`unknown_project: ${id}`);
  return hit;
}

export function createServer(opts: ServerOpts): McpServer {
  const server = new McpServer({ name: opts.name ?? "graph-craft-canvas", version: "0.2.0" });
  const readOnlyScope = opts.scope === "read";

  // One generic handler serves all tools; the SDK's per-tool overloads
  // cannot express it, hence the single contained cast below (bound!).
  type AnyHandler = (input: Record<string, unknown>) => Promise<unknown>;
  const bound = server.registerTool.bind(server) as unknown as (
    n: string,
    c: unknown,
    f: AnyHandler,
  ) => void;
  const register = (name: string, config: { description?: string; inputSchema?: unknown; annotations?: unknown }, cb: AnyHandler) =>
    bound(name, config, cb);

  for (const [name, def] of Object.entries(TOOLS) as [ToolName, ToolDef][]) {
    if (readOnlyScope && !def.readOnly) continue;
    const annotations = {
      readOnlyHint: !!def.readOnly,
      destructiveHint: !!def.destructive,
      idempotentHint: !!def.readOnly,
      openWorldHint: false,
    };

    if (def.special === "canvas_state") {
      register(name, { description: def.description, inputSchema: def.inputSchema, annotations }, async () => {
        try {
          const patch = await getPatch(opts);
          if (!patch || typeof patch !== "object") {
            return errorResult("canvas_not_ready: the app has not published a canvas snapshot yet");
          }
          return textResult(patch);
        } catch (e) {
          return bridgeError(e);
        }
      });
      continue;
    }

    const cmd = def.cmd;
    if (!cmd) continue;
    register(name, { description: def.description, inputSchema: def.inputSchema, annotations }, async (input) => {
      try {
        const { base_rev, ...rest } = input as Record<string, unknown>;
        const rev = typeof base_rev === "string" ? base_rev : undefined;

        // Validate project ids against the registry before the app touches
        // the filesystem (defence in depth; the app validates too).
        if (name === "open_project" || name === "rename_project" || name === "duplicate_project") {
          await requireProject(opts, String((rest as { id?: unknown }).id));
        }
        if (name === "get_project" && (rest as { id?: unknown }).id != null) {
          await requireProject(opts, String((rest as { id?: unknown }).id));
        }
        if (name === "delete_project") {
          const hit = await requireProject(opts, String((rest as { id?: unknown }).id));
          if (hit.label !== (rest as { name?: unknown }).name) {
            return errorResult(`confirmation_mismatch: pass name "${String(hit.label)}" to delete it`);
          }
        }

        const out = await callCmd(opts, cmd, def.args(rest), rev);
        if (!out.ok) {
          const err = out.error ?? "Command failed";
          if (/^Unknown command:/.test(err)) {
            const missing = err.split(":").slice(1).join(":").trim();
            const code = missing === "getImportModel" || missing === "proposeImportModel"
              ? "import_not_open" : "canvas_unavailable";
            return errorResult(`${code}: ${missing} is not registered (is the canvas board open?)`);
          }
          return errorResult(err, err === "dirty_board"
            ? { patch: out.result, retryable: true, hint: "Board changed; re-read get_canvas_state/get_drafts and retry with the new rev." }
            : {});
        }

        if (name === "export_png") {
          if (typeof out.result !== "string") {
            return errorResult("export_failed: the canvas could not be rendered (cross-origin images may taint it)");
          }
          const m = out.result.match(/^data:(image\/png);base64,(.+)$/);
          if (m) return { content: [{ type: "image", data: m[2], mimeType: m[1] }] };
          return errorResult("export_failed: unexpected PNG payload");
        }
        return textResult(out.result ?? null);
      } catch (e) {
        return bridgeError(e);
      }
    });
  }
  return server;
}

export async function runStdio(opts: ServerOpts): Promise<void> {
  const server = createServer(opts);
  await server.connect(new StdioServerTransport());
}
