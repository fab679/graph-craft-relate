/** Shared tool-definition shape and helpers for the canvas MCP surface. */
import { z } from "zod";

export interface ToolDef {
  description: string;
  inputSchema: Record<string, import("zod").ZodTypeAny>;
  /** App command name; null for tools handled specially by the server. */
  cmd: string | null;
  args: (input: any) => unknown;
  readOnly?: boolean;
  destructive?: boolean;
  special?: "canvas_state";
}

export const baseRev = z.string().optional().describe(
  "Revision from get_canvas_state the agent based this on; on mismatch the call fails dirty_board instead of overwriting human changes.",
);

export const limit = (def = 1000) =>
  z.number().int().min(1).max(10000).optional().describe(`Maximum items to return (default ${def}).`);

export function read(
  description: string,
  cmd: string,
  inputSchema: Record<string, import("zod").ZodTypeAny> = {},
  args: (input: any) => unknown = () => undefined,
): ToolDef {
  return { description, cmd, inputSchema, args, readOnly: true };
}

export function write(
  description: string,
  cmd: string,
  inputSchema: Record<string, import("zod").ZodTypeAny> = {},
  args: (input: any) => unknown = () => undefined,
  opts: { destructive?: boolean } = {},
): ToolDef {
  return { description, cmd, inputSchema, args, destructive: opts.destructive };
}

export const ids = z.array(z.string()).describe("Node ids.");
