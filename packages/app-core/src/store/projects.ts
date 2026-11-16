/**
 * Multi-project model: refs, kinds, and the per-craft ProjectStore.
 * The UI (manager, switcher, agents) is written once against this;
 * each craft maps it onto its own reality (targets, paths, endpoints).
 */

export type ProjectKind = "opfs" | "path" | "bundle" | "endpoint" | "memory";

export interface ProjectRef {
  id: string;
  kind: ProjectKind;
  label: string;
  detail?: string;
  /** Registry touch time (open/create/rename); useful for "last used". */
  updatedAt?: number;
}

export interface ProjectCaps {
  canCreateLocal: boolean;
  canImportBundle: boolean;
  canExportBundle: boolean;
  canImportProject: boolean;
  canExportProject: boolean;
  canDelete: boolean;
  canRename: boolean;
  canDuplicate: boolean;
}

/**
 * Neo4j → Relate import. The engine's `relate pull` talks to Neo4j's HTTP
 * Query API v2 (not Bolt), so `uri` must be an http(s) base URL.
 */
export interface Neo4jImportInput {
  label: string;
  /** HTTP Query API base URL; required unless `envFile` is given. */
  uri?: string;
  username?: string;
  password?: string;
  database?: string;
  /** Cypher statement(s); every statement must RETURN graph elements. */
  query: string;
  /** Permit Basic auth over plaintext HTTP to a non-loopback host. */
  allowPlaintext?: boolean;
  /**
   * Absolute path to an owner-only env file with NEO4J_URI,
   * NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE. Preferred for agents:
   * credentials stay out of tool arguments. Mutually exclusive with
   * uri/username/password.
   */
  envFile?: string;
  /** Existing folder to create the new project under. */
  parentDir?: string;
  /** Exact new project folder; must not exist. */
  targetDir?: string;
}

export interface Neo4jImportResult {
  project: ProjectRef;
  nodes: number;
  rels: number;
  /** The engine's one-line pull summary (safe to display). */
  summary: string;
}

export interface ProjectStore {
  readonly capabilities: ProjectCaps;
  /** Sync default (used before first list): usually the current target. */
  defaultId(): string;
  /** Currently open project id (persisted across reloads). */
  currentId(): string;
  list(): Promise<ProjectRef[]>;
  /** Switch project (persists, retargets the store, reloads). */
  open(id: string): Promise<void>;
  /** Create a project. New projects always start empty (never seeded). */
  create(input: { label: string; parentDir?: string }): Promise<ProjectRef>;
  /** Default parent folder for new projects (desktop only). */
  defaultDir?(): string | null;
  setDefaultDir?(dir: string): void;
  /** Ask the user for a default folder and persist it. */
  chooseDefaultDir?(): Promise<string | null>;
  /** Return the default folder, creating ~/Documents/GraphCraftRelate on first use. */
  ensureDefaultDir?(): Promise<string>;
  rename(id: string, label: string): Promise<void>;
  duplicate(id: string, label: string): Promise<ProjectRef>;
  remove(id: string): Promise<void>;
  exportBundle?(id: string): Promise<void>;
  importBundle?(): Promise<ProjectRef>;
  exportProject?(id: string): Promise<void>;
  importProject?(): Promise<ProjectRef>;
  /** Import a Neo4j subgraph into a new project (desktop engine only). */
  neo4jImport?(input: Neo4jImportInput): Promise<Neo4jImportResult>;
  info?(id: string): Promise<{ nodes?: number; rels?: number; bytes?: number }>;
}

/** Global (unscoped) keys for the project registry + open id. */
export const PROJECTS_KEY = "projects";
export const OPEN_PROJECT_KEY = "open-project";
export const DEFAULT_PROJECT_DIR_KEY = "default-project-dir";

export interface ProjectEntry {
  id: string;
  kind: ProjectKind;
  label: string;
  detail?: string;
  updatedAt: number;
}

export function projectLabel(id: string, kind: ProjectKind): string {
  if (kind === "opfs") return id.replace(/^opfs:/, "");
  if (kind === "memory") return "Scratch (memory)";
  if (kind === "endpoint") return id;
  const parts = id.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || id;
}

/** Drop every key in a project's scope (used when deleting a project). */
export function clearScope(storage: { scope(id: string): { keys(): string[]; remove(k: string): void } }, projectId: string): void {
  const scoped = storage.scope(projectId);
  for (const key of scoped.keys()) scoped.remove(key);
}

/**
 * Fresh installs (default target, empty registry, never opened anything)
 * land on the Projects page; everyone else lands in the Explorer.
 */
export function shouldLandOnProjects(
  globalStorage: { load<T>(key: string, fallback: T): T; loadRaw(key: string): string | null },
  projects: Pick<ProjectStore, "currentId" | "defaultId">,
): boolean {
  try {
    return (
      projects.currentId() === projects.defaultId() &&
      globalStorage.load<ProjectEntry[]>(PROJECTS_KEY, []).length === 0 &&
      !globalStorage.loadRaw(OPEN_PROJECT_KEY)
    );
  } catch {
    return false;
  }
}
