/** Saved perspectives (scenes): list, inspect, save, load, export, import, delete. */
import { z } from "zod";
import { baseRev, read, write, type ToolDef } from "./common.js";

export const PERSPECTIVE_TOOLS: Record<string, ToolDef> = {
  list_perspectives: read("List saved perspectives for the open project (name, node count, version, view/analysis/group flags).", "listPerspectives"),
  get_perspective: read("Read one saved perspective as JSON (ids, positions, view, styles, groups, analysis, notes).", "getPerspective",
    { name: z.string().describe("Perspective name.") }, (a) => a.name),
  open_perspective: write("Load a saved perspective into the live canvas.", "openPerspective",
    { name: z.string().describe("Perspective name."), base_rev: baseRev }, (a) => ({ name: a.name })),
  save_perspective: write("Save the current scene as a named perspective (name defaults to the Scenes panel field or Scene N).", "savePerspective",
    { name: z.string().optional().describe("Perspective name."), base_rev: baseRev }, (a) => a.name),
  set_notes: write("Set the scene notes (provenance/annotations) that ride along with a saved perspective.", "setNotes",
    { notes: z.string().max(5000), base_rev: baseRev }, (a) => a.notes),
  delete_perspective: write("Delete a saved perspective. Requires the exact perspective name as confirmation.", "deletePerspective",
    { name: z.string(), confirm: z.string().describe("Exact perspective name."), base_rev: baseRev },
    (a) => ({ name: a.name, confirm: a.confirm }), { destructive: true }),
  export_perspective: read("Export a perspective as JSON text (saved name, or the current scene when omitted).", "exportPerspective",
    { name: z.string().optional().describe("Perspective name; omit for the current scene.") }, (a) => a.name),
  import_perspective: write("Load a perspective object. Embedded snapshot nodes/edges become drafts by default (sync_drafts writes them to the database); mode merge dedupes against nodes already on the canvas.", "importPerspective",
    {
      scene: z.record(z.string(), z.unknown()).describe("Perspective JSON with an ids[] array."),
      mode: z.enum(["replace", "merge"]).optional().describe("replace (default) or merge with the current scene."),
      asDrafts: z.boolean().optional().describe("Default true when the scene has embedded node data; false loads the view only."),
      base_rev: baseRev,
    },
    (a) => ({ scene: a.scene, mode: a.mode, asDrafts: a.asDrafts })),
};
