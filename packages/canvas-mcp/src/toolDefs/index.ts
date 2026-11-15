/** The complete canvas MCP tool surface, grouped by concern. */
import type { ToolDef } from "./common.js";
import { ANALYSIS_TOOLS } from "./analysis.js";
import { CANVAS_TOOLS } from "./canvas.js";
import { DATA_TOOLS } from "./data.js";
import { PERSPECTIVE_TOOLS } from "./perspectives.js";
import { PROJECT_TOOLS } from "./projects.js";

export const TOOLS: Record<string, ToolDef> = {
  ...CANVAS_TOOLS,
  ...ANALYSIS_TOOLS,
  ...PERSPECTIVE_TOOLS,
  ...DATA_TOOLS,
  ...PROJECT_TOOLS,
};

export type ToolName = keyof typeof TOOLS;
export type { ToolDef } from "./common.js";
