/** Algorithm tools: run, live state, ends, result groups, cancel. */
import { z } from "zod";
import { baseRev, read, write, type ToolDef } from "./common.js";

const opts = z.record(z.string(), z.unknown()).optional().describe(
  "Algorithm options: directed, weightProp, weightMode, pathMaxHops, avoidSelection, damping, resolution, normBetw, wassermanFaust, eigIters, normHits, degMode, radiusKm, radiusKinds.",
);

export const ANALYSIS_TOOLS: Record<string, ToolDef> = {
  run_algorithm: write("Run a graph algorithm over the visible graph and return its live state. Kinds: path, wave, ego, components, communities, pagerank, betweenness, degree, closeness, eigenvector, cycles, hits, kcore, bridges, radius. For path, pass from/to or call set_analysis_ends first.", "runAlgorithm",
    {
      kind: z.string().describe("Algorithm name."),
      params: opts,
      from: z.string().optional().describe("Path start node id (path only)."),
      to: z.string().optional().describe("Path end node id (path only)."),
      base_rev: baseRev,
    },
    (a) => ({ kind: a.kind, params: { ...(a.params ?? {}), ...(a.from ? { from: a.from } : {}), ...(a.to ? { to: a.to } : {}) } })),
  get_analysis: read("Read live analysis state: kind, running, progress, info, result kind, overlay, result groups, node styles, params, ends, and the last run's stats/limitations.", "getAnalysis"),
  get_algorithm_catalog: read("List available algorithms (id, label, note) and the default option values.", "getAlgorithmCatalog"),
  set_analysis_ends: write("Set path endpoints (and optionally run the path).", "setAnalysisEnds",
    {
      from: z.string().optional(), to: z.string().optional(),
      run: z.boolean().optional().describe("Run the path immediately when both ends are set."),
      base_rev: baseRev,
    },
    (a) => ({ from: a.from, to: a.to, run: a.run })),
  save_analysis_groups: write("Save the current analysis result groups as user groups and clear the analysis overlay.", "saveAnalysisGroups",
    { base_rev: baseRev }),
  cancel_analysis: write("Cancel a running analysis.", "cancelAnalysis",
    { base_rev: baseRev }),
  clear_analysis: write("Clear the current analysis overlay and result state.", "clearAnalysis",
    { base_rev: baseRev }),
};
