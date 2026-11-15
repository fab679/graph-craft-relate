/**
 * Canvas tool definitions: MCP surface over the bridge command set.
 * The definitions live in ./toolDefs, grouped by concern; each tool maps
 * 1:1 onto a CanvasCommands entry (single-arg envelope) unless the server
 * special-cases it (get_canvas_state).
 */
export { TOOLS, type ToolDef, type ToolName } from "./toolDefs/index.js";
