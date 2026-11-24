/**
 * Relate ProjectStore: OPFS names + :memory: + http(s) endpoints everywhere,
 * plus real-file directory and .rl bundle projects on desktop (native
 * picker CRUD, sidecar clone/info). Project id == target string, so the
 * open project is always the store's current target.
 */
import {
  DEFAULT_PROJECT_DIR_KEY, OPEN_PROJECT_KEY, PROJECTS_KEY, PROJECT_CHANGED_EVENT, clearScope, projectLabel,
  type Neo4jImportInput, type Neo4jImportResult, type ProjectCaps, type ProjectEntry,
  type ProjectKind, type ProjectRef, type ProjectStore, type Storage,
} from "@graph-craft/core";
import { relateStore } from "./relate-store";
import { dirSafe, kindOf, safeName, uniqueName } from "./project-names";
import type { SystemDb } from "../system/db";
import { OpfsRunner } from "./drivers/opfs";
import { cloneStore, resolveStoreDir, runSidecar } from "./drivers/sidecar";
import { isDesktop } from "./drivers/sidecar-cmd";
import { open as pickOpen, save as pickSave } from "@tauri-apps/plugin-dialog";
import { copyFile, exists, mkdir, readDir, readTextFile, remove, rename, writeTextFile } from "@tauri-apps/plugin-fs";
import { basename, dirname, homeDir, isAbsolute, join } from "@tauri-apps/api/path";

/** Store path served for a project id (bundles serve in place). */
const storePathOf = async (id: string): Promise<string> =>
  kindOf(id) === "bundle" ? id : resolveStoreDir(id);

async function uniqueDir(parent: string, base: string): Promise<string> {
  let name = base, i = 2;
  while (await exists(await join(parent, name))) name = `${base}-${i++}`;
  return join(parent, name);
}

/**
 * Validate the Neo4j source URI. `relate pull` runs over the HTTP Query API,
 * but accepts the URI forms Neo4j tools print and maps them:
 *   neo4j+s://…            → https://…
 *   neo4j://host:7687     → http://host:7474
 *   bolt://host:7687      → http://host:7474
 * Other Bolt ports have no mapping and are refused.
 */
function neo4jBaseUrl(raw: string, allowPlaintext: boolean): string {
  const text = raw.trim().replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error("Neo4j URI must be http(s), neo4j+s:// (Aura), or neo4j:// / bolt:// on port 7687.");
  }
  if (url.username || url.password) {
    throw new Error("Remove credentials from the URI; enter them in the username and password fields.");
  }
  if (/\/query\/v2\/?$/i.test(url.pathname)) {
    throw new Error("Use the Neo4j base URI, not the /query/v2 endpoint.");
  }
  const scheme = url.protocol.replace(/:$/, "").toLowerCase();
  const host = url.hostname.toLowerCase();
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "::1"
    || host === "[::1]" || host.endsWith(".localhost");

  if (scheme === "http" || scheme === "https") {
    if (scheme === "http" && !loopback && !allowPlaintext) {
      throw new Error("Plaintext HTTP to a remote Neo4j host is blocked. Use https://, or enable “Allow plaintext” only on a trusted network.");
    }
    return text;
  }
  if (scheme === "neo4j+s") {
    // Aura: the engine maps this to https://<host>.
    return text;
  }
  if (scheme === "neo4j" || scheme === "bolt") {
    const port = url.port || "7687";
    if (port !== "7687") {
      throw new Error(`Bolt URI on port ${port} has no Query API mapping (7687 → 7474); use the explicit http(s) URI of the Query API.`);
    }
    if (!loopback && !allowPlaintext) {
      throw new Error("This Bolt URI maps to plaintext HTTP on port 7474. Use neo4j+s:// or https://, or enable “Allow plaintext” only on a trusted network.");
    }
    return text;
  }
  throw new Error("Neo4j URI must be http(s), neo4j+s:// (Aura), or neo4j:// / bolt:// on port 7687.");
}

/** Best-effort scrub of the password and URL userinfo from engine errors. */
function redactNeo4jError(text: string, password: string): string {
  let out = text;
  if (password.length >= 6) out = out.split(password).join("***");
  return out.replace(/(https?:\/\/)[^/\s@]+@/g, "$1***@");
}

interface ProjectManifest {
  label?: unknown;
}

/** Best-effort manifest label (self-describing project dirs). */
async function manifestLabel(dir: string): Promise<string | null> {
  try {
    const j = JSON.parse(await readTextFile(await join(dir, "project.json"))) as ProjectManifest;
    return typeof j.label === "string" && j.label.trim() ? j.label.trim() : null;
  } catch {
    return null;
  }
}

async function writeManifest(dir: string, label: string): Promise<void> {
  await writeTextFile(
    await join(dir, "project.json"),
    JSON.stringify({ label, createdAt: new Date().toISOString(), kind: "graph-craft-relate" }, null, 2),
  ).catch(() => {});
}

/** Shallow-copy a files/ dir (top-level files; subfolders stay behind). */
async function copyFilesDir(srcDir: string, dstDir: string): Promise<void> {
  const rows = await readDir(srcDir).catch(() => []);
  await mkdir(dstDir, { recursive: true });
  for (const e of rows) {
    if (e.isFile) await copyFile(await join(srcDir, e.name), await join(dstDir, e.name)).catch(() => {});
  }
}

async function copyDirRecursive(srcDir: string, dstDir: string): Promise<void> {
  // list first: a destination nested inside the source must not see itself
  const rows = await readDir(srcDir).catch(() => []);
  await mkdir(dstDir, { recursive: true });
  for (const e of rows) {
    const src = await join(srcDir, e.name);
    const dst = await join(dstDir, e.name);
    if (e.isDirectory) await copyDirRecursive(src, dst);
    else if (e.isFile) await copyFile(src, dst);
  }
}

/**
 * Delete a directory bottom-up. The fs plugin's `remove({recursive})` can
 * leave empty directories behind when a store is (or was) held open, so we
 * walk it explicitly and retry the final rmdir.
 */
async function removeDirRecursive(dir: string): Promise<void> {
  const rows = await readDir(dir).catch(() => []);
  for (const e of rows) {
    const p = await join(dir, e.name);
    if (e.isDirectory) await removeDirRecursive(p);
    else await remove(p).catch(() => {});
  }
  await remove(dir, { recursive: true }).catch(async () => {
    await remove(dir).catch(() => {});
  });
}

/** Tolerant scenes.json reader for project-folder import (bad files yield no scenes). */
export function parseExportedScenes(text: string): unknown[] {
  try {
    const o = JSON.parse(text) as { scenes?: unknown };
    return Array.isArray(o?.scenes) ? o.scenes : [];
  } catch {
    return [];
  }
}

export class RelateProjectStore implements ProjectStore {
  readonly capabilities: ProjectCaps;
  private storage: Storage;
  private system: SystemDb;
  private desktop = isDesktop();
  /** Sync mirror of the system registry (loaded in init(), written through). */
  private mirror: ProjectEntry[] = [];

  constructor(storage: Storage, system: SystemDb) {
    this.storage = storage;
    this.system = system;
    this.capabilities = {
      canCreateLocal: true,
      canImportBundle: this.desktop,
      canExportBundle: this.desktop,
      canImportProject: this.desktop,
      canExportProject: this.desktop,
      canDelete: true,
      canRename: true,
      canDuplicate: this.desktop, // web data-copy needs bundle export
    };
  }

  /** Load the mirror; imports the legacy localStorage registry once. */
  async init(): Promise<void> {
    // Seed the default folder for existing installs that already keep
    // projects in the conventional place; fresh installs create it on the
    // first project instead of asking an agent to open a picker.
    if (this.desktop && !this.defaultDir()) {
      const conventional = await join(await homeDir(), "Documents", "GraphCraftRelate");
      if (await exists(conventional).catch(() => false)) this.setDefaultDir(conventional);
    }
    const rows = await this.system.listProjects();
    if (rows.length) {
      this.mirror = rows.map((r) => ({
        id: r.id, kind: r.kind as ProjectKind, label: r.label,
        detail: r.detail, updatedAt: r.updatedAt,
      }));
      return;
    }
    if (await this.system.getMeta("registry-migrated")) {
      this.mirror = [];
      return;
    }
    const legacy = this.storage.load<ProjectEntry[]>(PROJECTS_KEY, []);
    for (const e of legacy.slice(0, 50)) {
      await this.system.upsertProject({
        id: e.id, kind: e.kind, label: e.label,
        detail: e.detail ?? e.id, updatedAt: e.updatedAt ?? Date.now(),
      });
    }
    for (const key of this.storage.keys()) {
      const m = key.match(/^noseed:(.+)$/);
      if (m) {
        await this.system.setFlag(m[1], "noseed");
        this.storage.remove(key);
      }
    }
    this.storage.remove(PROJECTS_KEY);
    await this.system.setMeta("registry-migrated", "1");
    this.mirror = legacy.slice(0, 50);
  }

  defaultId = () => relateStore.getTarget();
  currentId = () => relateStore.getTarget();

  private entries(): ProjectEntry[] {
    return this.mirror;
  }

  private saveMirror(entries: ProjectEntry[]) {
    this.mirror = entries.slice(0, 50);
  }

  private async persist(e: ProjectEntry): Promise<void> {
    await this.system.upsertProject({
      id: e.id, kind: e.kind, label: e.label,
      detail: e.detail ?? e.id, updatedAt: e.updatedAt,
    });
  }

  private touch(id: string, label?: string): ProjectEntry {
    const prev = this.entries().find((e) => e.id === id);
    const kind = kindOf(id);
    const entry: ProjectEntry = {
      id, kind, label: label ?? prev?.label ?? projectLabel(id, kind), detail: id,
      updatedAt: Date.now(),
    };
    this.saveMirror([entry, ...this.entries().filter((e) => e.id !== id)]);
    return entry;
  }

  /** Refresh the mirror from the system registry (external/MCP changes). */
  private async reload(): Promise<void> {
    try {
      const rows = await this.system.listProjects();
      this.mirror = rows.map((r) => ({
        id: r.id, kind: r.kind as ProjectKind, label: r.label, detail: r.detail, updatedAt: r.updatedAt,
      }));
    } catch {
      /* system DB unavailable: keep the in-memory mirror */
    }
  }

  async list(): Promise<ProjectRef[]> {
    await this.reload();
    const refs: ProjectRef[] = this.entries().map((e) => ({ id: e.id, kind: e.kind, label: e.label, detail: e.detail, updatedAt: e.updatedAt }));
    const current = this.currentId();
    if (!refs.some((r) => r.id === current)) {
      refs.unshift({ id: current, kind: kindOf(current), label: projectLabel(current, kindOf(current)), detail: current });
    }
    if (this.desktop) {
      // Prefer on-disk manifest labels for dir projects (self-describing).
      await Promise.all(refs.filter((r) => r.kind === "path").map(async (r) => {
        const label = await manifestLabel(r.id);
        if (label) r.label = label;
      }));
    }
    return refs;
  }

  async open(id: string): Promise<void> {
    await this.adopt(id);
    history.replaceState(null, "", location.pathname + location.search);
    // No reload: App remounts on the event (keeps MCP command results alive).
    window.dispatchEvent(new CustomEvent(PROJECT_CHANGED_EVENT, { detail: { id } }));
  }

  /** Switch target + registry without reloading (boot-time file intake). */
  async adopt(id: string): Promise<void> {
    const kind = kindOf(id);
    // Never register a phantom local project: an unknown path must not
    // become an openable (and later deletable) registry entry.
    if (this.desktop && (kind === "path" || kind === "bundle")) {
      if (!(await exists(id).catch(() => false))) throw new Error(`Unknown project: ${id}`);
    }
    await relateStore.setTarget(id);
    this.storage.save(OPEN_PROJECT_KEY, id);
    await this.persist(this.touch(id));
  }

  /**
   * Destructive fs operations only touch recognizable project folders:
   * a manifest or a `graph/` store. This is the last line of defence for
   * agent-driven delete/rename calls on a path that slipped into the registry.
   */
  private async assertProjectFolder(id: string, op: string): Promise<void> {
    const kind = kindOf(id);
    if (!this.desktop || (kind !== "path" && kind !== "bundle")) return;
    if (!(await exists(id).catch(() => false))) throw new Error(`Unknown project: ${id}`);
    if (kind === "bundle") return;
    const home = await homeDir().catch(() => "");
    if (home && id === home) throw new Error(`Refusing to ${op} the home directory`);
    const hasManifest = await exists(await join(id, "project.json")).catch(() => false);
    const hasGraph = await exists(await join(id, "graph")).catch(() => false);
    if (!hasManifest && !hasGraph) throw new Error(`Refusing to ${op} ${id}: not a Graph Craft project folder`);
  }

  /** Default parent folder for new projects. */
  defaultDir(): string | null {
    if (!this.desktop) return null;
    const saved = this.storage.loadRaw(DEFAULT_PROJECT_DIR_KEY);
    return saved?.trim() || null;
  }

  setDefaultDir(dir: string): void {
    const clean = dir.trim();
    if (clean) this.storage.saveRaw(DEFAULT_PROJECT_DIR_KEY, clean);
    else this.storage.remove(DEFAULT_PROJECT_DIR_KEY);
  }

  async chooseDefaultDir(): Promise<string | null> {
    const picked = await pickOpen({
      directory: true,
      title: "Choose the default folder for new projects",
      defaultPath: this.defaultDir() ?? await homeDir(),
    });
    if (typeof picked !== "string") return null;
    await mkdir(picked, { recursive: true }).catch(() => {});
    this.setDefaultDir(picked);
    return picked;
  }

  async ensureDefaultDir(): Promise<string> {
    const saved = this.defaultDir();
    if (saved) {
      await mkdir(saved, { recursive: true }).catch(() => {});
      return saved;
    }
    // First run: a predictable folder under Documents, so agents can create
    // projects without opening a native picker.
    const dir = await join(await homeDir(), "Documents", "GraphCraftRelate");
    await mkdir(dir, { recursive: true }).catch(() => {});
    this.setDefaultDir(dir);
    return dir;
  }

  async create(input: { label: string; parentDir?: string }): Promise<ProjectRef> {
    if (this.desktop) return this.createDir(input.label.trim() || "graph", input.parentDir);
    const base = safeName(input.label);
    const taken = new Set(this.entries().map((e) => e.id.replace(/^opfs:/, "")));
    const id = `opfs:${uniqueName(taken, base)}`;
    const name = id.slice("opfs:".length);
    // Created projects start empty: the flag opts out of the empty-DB
    // auto-seed, which exists only for the default first-run project.
    await this.system.setFlag(id, "noseed");
    await this.persist(this.touch(id, input.label.trim() || name));
    await this.open(id);
    return { id, kind: "opfs", label: input.label.trim() || name, detail: id };
  }

  private async createDir(label: string, parentArg?: string): Promise<ProjectRef> {
    let parent = parentArg?.trim() || this.defaultDir();
    if (!parent) {
      const picked = await pickOpen({
        directory: true,
        title: "Choose where to keep new projects",
        defaultPath: await join(await homeDir(), "Documents", "GraphCraftRelate"),
      });
      if (typeof picked !== "string") throw new Error("No folder chosen");
      parent = picked;
      this.setDefaultDir(parent);
    }
    await mkdir(parent, { recursive: true }).catch(() => {});
    const dir = await uniqueDir(parent, dirSafe(label));
    await mkdir(dir, { recursive: true });
    await mkdir(await join(dir, "files"), { recursive: true });
    await writeManifest(dir, label);
    await this.system.setFlag(dir, "noseed");
    await this.persist(this.touch(dir, label));
    await this.open(dir);
    return { id: dir, kind: "path", label, detail: dir };
  }

  async rename(id: string, label: string): Promise<void> {
    const kind = kindOf(id);
    if ((kind === "path" || kind === "bundle") && this.desktop) {
      await this.assertProjectFolder(id, "rename");
      // Renaming the open project: stop its sidecar first so it cannot keep
      // writing through the old path while the directory moves.
      if (id === this.currentId()) await relateStore.closeAgentAccess();
      const parent = await dirname(id);
      const ext = kind === "bundle" ? ".rl" : "";
      const next = await uniqueDir(parent, `${dirSafe(label)}${ext}`);
      await rename(id, next);
      clearScope(this.storage, id);
      await this.system.removeProject(id);
      this.saveMirror(this.entries().filter((e) => e.id !== id));
      await this.persist(this.touch(next, label));
      if (kind === "path") await writeManifest(next, label);
      if (id === this.currentId()) await this.open(next);
      return;
    }
    const e = this.entries().find((x) => x.id === id);
    if (e) {
      e.label = label;
      e.updatedAt = Date.now();
      await this.persist(e);
    } else {
      await this.persist(this.touch(id, label));
    }
  }

  async duplicate(id: string, label: string): Promise<ProjectRef> {
    if (!this.desktop) throw new Error("Duplicate needs the desktop app (bundle export)");
    const kind = kindOf(id);
    const parent = await dirname(id);
    if (kind === "bundle") {
      const dst = await uniqueDir(parent, `${dirSafe(label)}.rl`);
      await copyFile(id, dst);
      await this.persist(this.touch(dst, label));
      return { id: dst, kind: "bundle", label, detail: dst };
    }
    if (kind !== "path") throw new Error(`Cannot duplicate ${kind} projects`);
    const dst = await uniqueDir(parent, dirSafe(label));
    // `relate clone` creates the destination store itself; pre-creating
    // graph/ makes it fail with "clone destination already exists".
    await mkdir(dst, { recursive: true });
    const src = await storePathOf(id);
    if (await exists(src)) await cloneStore(src, await join(dst, "graph"));
    await copyFilesDir(await join(id, "files"), await join(dst, "files"));
    await writeManifest(dst, label);
    await this.persist(this.touch(dst, label));
    return { id: dst, kind: "path", label, detail: dst };
  }

  async remove(id: string): Promise<void> {
    // Deleting the open project is allowed: switch to another project first
    // so its sidecar/store handles close before the directory is removed.
    if (id === this.currentId()) {
      const next = this.entries().find((e) => e.id !== id);
      if (!next) throw new Error("Cannot delete the only project — create another project first");
      await this.open(next.id);
    }
    const kind = kindOf(id);
    if ((kind === "path" || kind === "bundle") && this.desktop) {
      await this.assertProjectFolder(id, "delete");
      if (kind === "bundle") await remove(id);
      else await removeDirRecursive(id);
    } else {
      const m = id.match(/^opfs:([A-Za-z0-9_-]{1,64})$/);
      if (m) {
        const runner = new OpfsRunner(m[1]);
        try {
          await runner.run("MATCH (n) DETACH DELETE n");
        } finally {
          runner.close?.();
        }
      }
    }
    clearScope(this.storage, id);
    await this.system.removeProject(id);
    this.saveMirror(this.entries().filter((e) => e.id !== id));
  }

  async exportBundle(id: string): Promise<void> {
    const kind = kindOf(id);
    if (kind !== "path" && kind !== "bundle") throw new Error("Only file projects export to .rl");
    const store = await storePathOf(id);
    if (kind === "path" && !(await exists(store))) throw new Error("Open the project once before exporting");
    const dst = await pickSave({
      title: "Export .rl bundle",
      defaultPath: `${projectLabel(id, kind)}.rl`,
      filters: [{ name: "Relate bundle", extensions: ["rl"] }],
    });
    if (!dst) return;
    const out = dst.toLowerCase().endsWith(".rl") ? dst : `${dst}.rl`;
    if (kind === "bundle") await copyFile(id, out);
    else await cloneStore(store, out);
  }

  async importBundle(): Promise<ProjectRef> {
    const src = await pickOpen({
      title: "Import .rl bundle",
      filters: [{ name: "Relate bundle", extensions: ["rl"] }],
      multiple: false,
    });
    if (typeof src !== "string") throw new Error("No bundle chosen");
    const parent = await pickOpen({ directory: true, title: "Choose where to keep the project", defaultPath: await dirname(src) });
    if (typeof parent !== "string") throw new Error("No folder chosen");
    const label = await basename(src, ".rl");
    const dir = await uniqueDir(parent, dirSafe(label));
    await mkdir(dir, { recursive: true });
    await cloneStore(src, await join(dir, "graph"));
    await mkdir(await join(dir, "files"), { recursive: true });
    await writeManifest(dir, label || dirSafe(label));
    this.touch(dir, label || dirSafe(label));
    await this.open(dir);
    return { id: dir, kind: "path", label: label || dirSafe(label), detail: dir };
  }

  /** Whole-project export: data + files + scenes + manifest into a folder. */
  async exportProject(id: string): Promise<void> {
    const kind = kindOf(id);
    if (kind !== "path" && kind !== "bundle") throw new Error("Only file projects export as folders");
    const label = this.entries().find((e) => e.id === id)?.label ?? projectLabel(id, kind);
    const parent = await pickOpen({ directory: true, title: "Choose where to export the project" });
    if (typeof parent !== "string") throw new Error("No folder chosen");
    const dir = await uniqueDir(parent, dirSafe(label));
    if (kind === "path") {
      await copyDirRecursive(id, dir);
      try {
        const manifestPath = await join(dir, "project.json");
        const manifest = JSON.parse(await readTextFile(manifestPath)) as Record<string, unknown>;
        manifest.exportedAt = new Date().toISOString();
        await writeTextFile(manifestPath, JSON.stringify(manifest, null, 2));
      } catch {
        /* manifest stays as copied */
      }
    } else {
      await mkdir(dir, { recursive: true });
      await cloneStore(id, await join(dir, "graph"));
      await mkdir(await join(dir, "files"), { recursive: true });
      await writeManifest(dir, label);
    }
    const scenes = this.storage.scope(id).load<unknown[]>("scenes", []);
    await writeTextFile(
      await join(dir, "scenes.json"),
      JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), scenes }, null, 2),
    );
  }

  /** Whole-project import: adopt an exported folder (data + scenes restored). */
  async importProject(): Promise<ProjectRef> {
    const src = await pickOpen({ directory: true, title: "Choose a project folder" });
    if (typeof src !== "string") throw new Error("No folder chosen");
    let manifest: { label?: string };
    try {
      manifest = JSON.parse(await readTextFile(await join(src, "project.json"))) as { label?: string };
    } catch {
      throw new Error("Not a Graph Craft project folder (missing project.json)");
    }
    if (!(await exists(await join(src, "graph")).catch(() => false))) {
      throw new Error("Not a Graph Craft project folder (missing graph data)");
    }
    const parent = await pickOpen({ directory: true, title: "Choose where to keep the project", defaultPath: await dirname(src) });
    if (typeof parent !== "string") throw new Error("No folder chosen");
    const label = manifest.label || dirSafe(await basename(src));
    const dir = await uniqueDir(parent, dirSafe(label));
    await copyDirRecursive(src, dir);
    try {
      const scenes = parseExportedScenes(await readTextFile(await join(dir, "scenes.json")));
      this.storage.scope(dir).save("scenes", scenes);
    } catch {
      /* no scenes file: fine */
    }
    this.touch(dir, label);
    await this.open(dir);
    return { id: dir, kind: "path", label, detail: dir };
  }

  /**
   * Neo4j → Relate import into a **new** project folder. Credentials are
   * passed to the one-shot sidecar as environment variables (or read by the
   * sidecar from an owner-only `envFile`) and are never persisted, logged, or
   * included in the returned project. `parentDir`/`targetDir` make this
   * non-interactive for MCP; omitting both opens the native folder picker.
   */
  async neo4jImport(input: Neo4jImportInput): Promise<Neo4jImportResult> {
    if (!this.desktop) throw new Error("Neo4j import needs the desktop app");
    const label = input.label.trim() || "Neo4j import";
    const query = input.query.trim();
    if (!query) throw new Error("A Cypher query is required");

    const envFile = input.envFile?.trim();
    const password = input.password ?? "";
    const hasFields = !!(input.uri?.trim() || input.username?.trim() || password || input.database?.trim());
    if (envFile && hasFields) {
      throw new Error("Pass either envFile or uri/username/password/database, not both.");
    }
    let env: Record<string, string> | undefined;
    if (envFile) {
      if (!(await isAbsolute(envFile))) throw new Error("envFile must be an absolute path");
      // Do not read/stat the file here: it holds the password, and the fs
      // plugin may be scoped away from the user's chosen location. The
      // sidecar reads it natively and reports a clear error if it is missing.
    } else {
      const uri = neo4jBaseUrl(input.uri ?? "", !!input.allowPlaintext);
      const username = (input.username ?? "").trim();
      if (!username) throw new Error("Neo4j username is required");
      if (!password) throw new Error("Neo4j password is required");
      env = { NEO4J_URI: uri, NEO4J_USERNAME: username, NEO4J_PASSWORD: password };
      const database = input.database?.trim();
      if (database) env.NEO4J_DATABASE = database;
    }

    // Destination: explicit target, explicit parent, or the native picker.
    let dir: string;
    const targetDir = input.targetDir?.trim();
    const parentDir = input.parentDir?.trim();
    if (targetDir) {
      if (!(await isAbsolute(targetDir))) throw new Error("targetDir must be an absolute path");
      if (await exists(targetDir).catch(() => false)) throw new Error(`Target already exists: ${targetDir}`);
      const parent = await dirname(targetDir);
      if (!(await exists(parent).catch(() => false))) throw new Error(`Parent folder does not exist: ${parent}`);
      const home = await homeDir().catch(() => "");
      if (targetDir === "/" || (home && targetDir === home) || /^[A-Za-z]:[\\/]?$/.test(parent)) {
        throw new Error("Refusing to import into a root or home directory");
      }
      dir = targetDir;
    } else if (parentDir) {
      if (!(await isAbsolute(parentDir))) throw new Error("parentDir must be an absolute path");
      if (!(await exists(parentDir).catch(() => false))) throw new Error(`Parent folder does not exist: ${parentDir}`);
      if (parentDir === "/" || /^[A-Za-z]:[\\/]?$/.test(parentDir)) {
        throw new Error("Refusing to create a project in a filesystem root");
      }
      dir = await uniqueDir(parentDir, dirSafe(label));
    } else {
      const parent = await pickOpen({
        directory: true,
        title: "Choose where to keep the imported project",
        defaultPath: await homeDir(),
      });
      if (typeof parent !== "string") throw new Error("No folder chosen");
      dir = await uniqueDir(parent, dirSafe(label));
    }

    await mkdir(dir, { recursive: true });
    await mkdir(await join(dir, "files"), { recursive: true });
    await writeManifest(dir, label);

    // Do not pre-create graph/: `relate pull` creates the destination store.
    const args = ["pull", "--query", query, "--database", await join(dir, "graph")];
    if (envFile) args.push("--from", envFile);
    if (input.allowPlaintext) args.push("--allow-plaintext");

    let out: { code: number; stdout: string; stderr: string };
    try {
      out = await runSidecar(args, env);
    } catch (e) {
      await removeDirRecursive(dir).catch(() => {});
      throw e;
    }
    if (out.code !== 0) {
      await removeDirRecursive(dir).catch(() => {});
      const detail = redactNeo4jError(out.stderr.trim() || out.stdout.trim(), password);
      throw new Error(detail || `Neo4j import failed (exit ${out.code})`);
    }

    await this.system.setFlag(dir, "noseed").catch(() => {});
    const project = this.touch(dir, label);
    await this.persist(project);
    const info = await this.info(dir).catch(() => ({ nodes: undefined, rels: undefined }));
    return {
      project: { id: dir, kind: "path", label, detail: dir, updatedAt: project.updatedAt },
      nodes: info.nodes ?? 0,
      rels: info.rels ?? 0,
      summary: redactNeo4jError(out.stdout.trim(), password),
    };
  }

  async info(id: string): Promise<{ nodes?: number; rels?: number; bytes?: number }> {
    const kind = kindOf(id);
    if (kind !== "path" && kind !== "bundle") throw new Error("Local info only");
    const store = await storePathOf(id);
    if (kind === "path" && !(await exists(store))) throw new Error("Unopened project");
    // For the project the app has open, the live store is authoritative: a
    // separate `relate info` process reads the on-disk checkpoint and can
    // report pre-sync counts while the server still holds recent writes.
    const live = id === relateStore.getTarget() ? await relateStore.liveCounts() : null;
    const r = await runSidecar(["info", "--database", store, "--json"]);
    if (r.code !== 0) {
      if (live) return live;
      throw new Error(r.stderr.trim() || "info failed");
    }
    const j = JSON.parse(r.stdout) as { node_count?: number; rel_count?: number; total_bytes?: number };
    return {
      nodes: live?.nodes ?? (typeof j.node_count === "number" ? j.node_count : undefined),
      rels: live?.rels ?? (typeof j.rel_count === "number" ? j.rel_count : undefined),
      bytes: typeof j.total_bytes === "number" ? j.total_bytes : undefined,
    };
  }

}

export const relateProjects = (storage: Storage, system: SystemDb) => new RelateProjectStore(storage, system);
