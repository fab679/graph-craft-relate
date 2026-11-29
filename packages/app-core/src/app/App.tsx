/**
 * App entry: migrates legacy keys once, scopes storage to the open
 * project, routes `#/projects` to the Projects page, and wraps both in
 * store/storage providers. Keep this file thin.
 */
import { useEffect, useMemo, useState } from "react";
import { StoreProvider, migrateLegacyKeys, shouldLandOnProjects, type GraphStore, type ProjectRef, type ProjectStore, type Storage } from "../store";
import { useMcpPoller, type McpTransport } from "../hooks/useMcpPoller";
import { useTheme } from "../hooks/useTheme";
import type { OmarchyApi } from "../hooks/omarchyTheme";
import { registerCanvasCommands } from "../canvasCommands";
import { startCanvasMcpBridge } from "../mcpBridge";
import type { FileSystem } from "../files/files";
import type { AuthApi } from "../auth/auth";
import { AuthPage } from "../pages/AuthPage";
import { PROJECT_CHANGED_EVENT, PROJECTS_CHANGED_EVENT } from "./constants";
import { Explorer } from "./Explorer";
import { DataPage } from "../pages/DataPage";
import { ProjectsPage } from "../pages/ProjectsPage";
import { SettingsPage } from "../pages/SettingsPage";

/** Root application component rendered by each craft with its backend store. */
export function App(p: { store: GraphStore; storage: Storage; projects: ProjectStore; mcpTransport?: McpTransport; fs?: FileSystem; auth?: AuthApi; initialAuthed?: boolean; authFirstRun?: boolean; omarchy?: OmarchyApi; version?: string }) {
  // Apply theme/accent before any route renders (Projects/Auth included).
  useTheme(p.storage, p.omarchy);
  const [openId, setOpenId] = useState(() => p.projects.currentId());
  const [authed, setAuthed] = useState(() => !p.auth || !!p.initialAuthed);
  const scoped = useMemo(() => {
    migrateLegacyKeys(p.storage, openId);
    return p.storage.scope(openId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.storage, p.projects, openId]);
  type Route = "projects" | "explorer" | "data" | "settings";
  const [route, setRoute] = useState<Route>(() => {
    if (location.hash.startsWith("#/data")) return "data";
    if (location.hash.startsWith("#/settings")) return "settings";
    if (location.hash.startsWith("#/projects")) return "projects";
    return shouldLandOnProjects(p.storage, p.projects) ? "projects" : "explorer";
  });
  const [openLabel, setOpenLabel] = useState("");
  useEffect(() => {
    let live = true;
    p.projects.list().then(
      (rows) => { if (live) setOpenLabel(rows.find((r) => r.id === openId)?.label ?? ""); },
      () => {},
    );
    return () => { live = false; };
  }, [p.projects, openId]);
  // App-level agent session: the poller and project commands survive route
  // changes, so agents see where the app is on every board.
  useMcpPoller(p.mcpTransport, () => {
    const c = typeof window !== "undefined" ? window.__graphCraftCanvasState?.() : null;
    return {
      board: !authed ? "auth" : route === "explorer" ? "canvas" : route,
      route: location.hash || "#/",
      selection: c?.selection ?? [],
      view: c?.view ?? null,
      dirty: c?.dirty ?? 0,
      project: authed ? openId : "",
      projectLabel: authed ? openLabel : "",
      sceneNodes: c?.sceneNodes ?? 0,
      sceneEdges: c?.sceneEdges ?? 0,
      analysis: c?.analysis ?? null,
      perspectives: c?.perspectives ?? 0,
      groups: c?.groups ?? 0,
      layout: c?.layout,
      hiddenTypes: c?.hiddenTypes,
      hiddenRel: c?.hiddenRel,
      theme: c?.theme,
    };
  });
  useEffect(() => {
    if (!authed) return;
    // Project commands validate against the registry: an agent can never
    // invent a project (and then delete an arbitrary directory through it).
    const known = async (id: string) => {
      const rows = await p.projects.list();
      const hit = rows.find((r) => r.id === id);
      if (!hit) throw new Error(`Unknown project: ${id}`);
      return hit;
    };
    const unregister = registerCanvasCommands({
      navigate: (route) => {
        const target = route === "projects" || route === "data" || route === "settings" ? route : "explorer";
        if (target === "explorer") {
          history.pushState(null, "", location.pathname + location.search);
          setRoute("explorer");
          return { board: "canvas" };
        }
        location.hash = `#/${target}`;
        setRoute(target);
        return { board: target };
      },
      listProjects: async (input?: { limit?: number; offset?: number }) => {
        const current = p.projects.currentId();
        const rows = (await p.projects.list()).map((r) => ({ ...r, current: r.id === current }));
        const offset = Math.max(0, Math.round(Number(input?.offset) || 0));
        const limit = Math.min(1000, Math.max(1, Math.round(Number(input?.limit) || 100)));
        return rows.slice(offset, offset + limit);
      },
      getProjectInfo: async (id) => {
        const target = id || p.projects.currentId();
        const ref = await known(target);
        let info: Record<string, unknown> | null = null;
        if (p.projects.info) {
          try {
            info = { ...(await p.projects.info(target)) };
          } catch (e) {
            info = { error: e instanceof Error ? e.message : String(e) };
          }
        }
        return { ...ref, current: target === p.projects.currentId(), info };
      },
      openProject: async (id) => { await known(id); await p.projects.open(id); return { opened: id }; },
      createProject: async (input) => {
        // Agents create into the configured default folder; only a first-run
        // user without a setting is asked once.
        const parentDir = p.projects.ensureDefaultDir ? await p.projects.ensureDefaultDir() : undefined;
        const ref = await p.projects.create({ label: input?.label?.trim() || "Untitled", parentDir });
        window.dispatchEvent(new Event(PROJECTS_CHANGED_EVENT));
        return ref;
      },
      renameProject: async (input) => {
        await known(input.id);
        await p.projects.rename(input.id, input.label);
        window.dispatchEvent(new Event(PROJECTS_CHANGED_EVENT));
        return p.projects.list();
      },
      duplicateProject: async (input) => {
        await known(input.id);
        const ref = await p.projects.duplicate(input.id, input.label);
        window.dispatchEvent(new Event(PROJECTS_CHANGED_EVENT));
        return ref;
      },
      deleteProject: async (input) => {
        const ref = await known(input.id);
        if (input.confirm !== ref.label) throw new Error(`confirmation_mismatch: pass confirm "${ref.label}"`);
        // The store switches away from the open project before deleting it.
        await p.projects.remove(input.id);
        window.dispatchEvent(new Event(PROJECTS_CHANGED_EVENT));
        return p.projects.list();
      },
      neo4jImport: async (input) => {
        const projects = p.projects;
        const importFn = projects.neo4jImport;
        if (!importFn) throw new Error("Neo4j import is not available in this build");
        if (!input?.targetDir && !input?.parentDir) {
          throw new Error("targetDir or parentDir is required for an MCP import");
        }
        // Call through the store: the method uses `this.desktop` and friends.
        const result = await importFn.call(projects, input);
        window.dispatchEvent(new Event(PROJECTS_CHANGED_EVENT));
        if (input.open) await projects.open(result.project.id);
        return result;
      },
    });
    const stopBridge = startCanvasMcpBridge(() => (typeof window !== "undefined" ? window.__graphCraftCommands : undefined));
    return () => { stopBridge(); unregister(); };
  }, [p.projects, authed]);
  useEffect(() => {
    const onHash = () => {
      if (location.hash.startsWith("#/data")) setRoute("data");
      else if (location.hash.startsWith("#/settings")) setRoute("settings");
      else if (location.hash.startsWith("#/projects")) setRoute("projects");
      else setRoute("explorer");
    };
    const onProject = (e: Event) => {
      const id = (e as CustomEvent).detail?.id;
      if (typeof id === "string" && id) {
        setOpenId(id);
        setRoute("explorer");
      }
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener(PROJECT_CHANGED_EVENT, onProject);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener(PROJECT_CHANGED_EVENT, onProject);
    };
  }, []);
  const goExplorer = () => {
    history.pushState(null, "", location.pathname + location.search);
    setRoute("explorer");
  };
  const goProjects = () => {
    location.hash = "#/projects";
  };
  const doLogout = () => {
    void p.auth?.logout().finally(() => setAuthed(false));
  };
  if (p.auth && !authed) {
    return <AuthPage api={p.auth} firstRun={!!p.authFirstRun} onDone={() => setAuthed(true)} />;
  }
  return (
    <StoreProvider key={openId} env={{ store: p.store, storage: scoped, globalStorage: p.storage, projects: p.projects }}>
      {route === "data" && p.fs
        ? (
          <DataRoute
            fs={p.fs} store={p.store} projects={p.projects}
            onBack={goProjects} onInvalid={goExplorer}
          />
        )
        : route === "settings"
          ? <SettingsPage transport={p.mcpTransport} store={p.store} storage={scoped} projects={p.projects} projectLabel={openLabel} onBack={goProjects} omarchy={p.omarchy} version={p.version} />
          : route === "projects"
            ? <ProjectsPage projects={p.projects} storage={p.storage} fs={p.fs} mcpTransport={p.mcpTransport} store={p.store} onBack={goExplorer} onLogout={p.auth ? doLogout : undefined} />
            : <Explorer store={p.store} storage={scoped} projects={p.projects} mcpTransport={p.mcpTransport} fs={p.fs} auth={p.auth} onLogout={p.auth ? doLogout : undefined} />}
    </StoreProvider>
  );
}

/** Resolves the open file project for the Data view (bounces otherwise). */
function DataRoute(p: {
  fs: FileSystem; store: GraphStore; projects: ProjectStore;
  onBack: () => void; onInvalid: () => void;
}) {
  const [ref, setRef] = useState<ProjectRef | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    p.projects.list().then(
      (rows) => {
        if (!live) return;
        const current = p.projects.currentId();
        const hit = rows.find((r) => r.id === current) ?? null;
        setRef(hit && (hit.kind === "path" || hit.kind === "bundle") ? hit : null);
      },
      () => { if (live) setRef(null); },
    );
    return () => { live = false; };
  }, [p.projects]);
  useEffect(() => {
    if (ref === null) p.onInvalid();
  }, [ref, p]);
  if (!ref) return null;
  return <DataPage fs={p.fs} store={p.store} project={ref} projectDir={ref.id} onBack={p.onBack} />;
}
