/** Project tools: registry listing/info and CRUD (validated in the app too). */
import { z } from "zod";
import { baseRev, read, write, type ToolDef } from "./common.js";

export const PROJECT_TOOLS: Record<string, ToolDef> = {
  list_projects: read("List projects (id, kind, label, target, current flag). Paginated: pass limit/offset to page through large registries.", "listProjects",
    {
      limit: z.number().int().min(1).max(1000).optional().describe("Maximum projects to return (default 100, max 1000)."),
      offset: z.number().int().min(0).optional().describe("Projects to skip (default 0)."),
    },
    (a) => ({ limit: a.limit, offset: a.offset })),
  get_project: read("Read one project (or the open project): ref, current flag, capabilities, and node/relationship/size info.", "getProjectInfo",
    { id: z.string().optional().describe("Project id; omit for the open project.") }, (a) => a.id),
  open_project: write("Open a registered project by id (switches the canvas to it). Unknown ids are rejected.", "openProject",
    { id: z.string().describe("Project id."), base_rev: baseRev }, (a) => a.id),
  create_project: write("Create an empty project and open it under the configured default project folder (Settings → Default project folder). No native folder picker.", "createProject",
    { label: z.string().describe("Project name."), base_rev: baseRev }, (a) => ({ label: a.label })),
  rename_project: write("Rename a registered project.", "renameProject",
    { id: z.string(), label: z.string().describe("New name."), base_rev: baseRev },
    (a) => ({ id: a.id, label: a.label })),
  duplicate_project: write("Duplicate a registered project under a new name (desktop file projects; web OPFS cannot duplicate).", "duplicateProject",
    { id: z.string(), label: z.string().describe("Name for the copy."), base_rev: baseRev },
    (a) => ({ id: a.id, label: a.label })),
  delete_project: write("Delete a project and its data. Requires the exact project label as confirmation; the open project cannot be deleted.", "deleteProject",
    { id: z.string(), name: z.string().describe("Exact project label (confirmation)."), base_rev: baseRev },
    (a) => ({ id: a.id, confirm: a.name }), { destructive: true }),
  import_neo4j: write(
    "Import a Neo4j/Aura subgraph into a NEW Relate project using the engine's HTTP Query API v2 pull. Existing projects are never modified. Provide targetDir (exact new folder) or parentDir (create a subfolder); credentials via envFile (recommended) or uri/username/password. The password is used once and is not persisted. Set open:true to switch to the new project.",
    "neo4jImport",
    {
      label: z.string().describe("Project name."),
      query: z.string().describe("Cypher statement(s); every statement must RETURN graph elements. Default: all nodes and relationships."),
      targetDir: z.string().optional().describe("Exact new project folder; must not exist. Absolute path."),
      parentDir: z.string().optional().describe("Existing folder to create the new project under. Absolute path."),
      envFile: z.string().optional().describe("Absolute path to a 0600 env file with NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE. Preferred over passing a password in tool arguments."),
      uri: z.string().optional().describe("Neo4j source URI: http(s) Query API, neo4j+s:// (Aura), or neo4j:// / bolt:// on port 7687 (mapped to HTTP 7474). Other Bolt ports are refused."),
      username: z.string().optional(),
      password: z.string().optional().describe("Prefer envFile: MCP hosts may log tool arguments."),
      database: z.string().optional().describe("Neo4j database name; blank for the server default."),
      allowPlaintext: z.boolean().optional().describe("Permit Basic auth over plaintext HTTP to a non-loopback host (trusted networks only)."),
      open: z.boolean().optional().describe("Open the new project after a successful import."),
      base_rev: baseRev,
    },
    (a) => ({
      label: a.label, query: a.query, targetDir: a.targetDir, parentDir: a.parentDir,
      envFile: a.envFile, uri: a.uri, username: a.username, password: a.password,
      database: a.database, allowPlaintext: a.allowPlaintext, open: a.open,
    }),
  ),
};
