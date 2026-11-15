/** Project list + mutations over the craft's ProjectStore. */
import { useCallback, useEffect, useState } from "react";
import type { ProjectRef, ProjectStore } from "../store";
import { PROJECTS_CHANGED_EVENT } from "../app/constants";

export function useProjects(projects: ProjectStore) {
  const [list, setList] = useState<ProjectRef[]>([]);
  const [current, setCurrent] = useState<string>(() => {
    try {
      return projects.currentId();
    } catch {
      return projects.defaultId();
    }
  });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [infos, setInfos] = useState<Record<string, { nodes?: number; rels?: number; bytes?: number }>>({});

  const refresh = useCallback(async () => {
    try {
      const rows = await projects.list();
      setList(rows);
      if (projects.info) {
        const settled = await Promise.allSettled(
          rows.map((r) => projects.info!(r.id).then((info) => [r.id, info] as const)),
        );
        const next: Record<string, { nodes?: number; rels?: number; bytes?: number }> = {};
        for (const s of settled) if (s.status === "fulfilled") next[s.value[0]] = s.value[1];
        setInfos(next);
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not list projects");
    } finally {
      setLoaded(true);
    }
  }, [projects]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  // MCP/agent mutations refresh the visible list without a reload.
  useEffect(() => {
    const on = () => void refresh();
    window.addEventListener(PROJECTS_CHANGED_EVENT, on);
    return () => window.removeEventListener(PROJECTS_CHANGED_EVENT, on);
  }, [refresh]);

  const mutate = async (verb: string, fn: () => Promise<ProjectRef | void>) => {
    setBusy(true);
    setMsg(`${verb}…`);
    try {
      const r = await fn();
      await refresh();
      const name = r && typeof r === "object" && "label" in r ? ` “${(r as ProjectRef).label}”` : "";
      setMsg(`${verb}${name}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : `${verb} failed`);
    } finally {
      setBusy(false);
    }
  };

  /** open() reloads on success, so it never refreshes. */
  const open = async (id: string) => {
    setBusy(true);
    setMsg("Opening…");
    try {
      await projects.open(id);
      setCurrent(id);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Open failed");
      setBusy(false);
    }
  };

  return {
    list, current, msg, busy, loaded, infos, refresh, open,
    caps: projects.capabilities,
    currentLabel: list.find((r) => r.id === current)?.label ?? "",
    create: (label: string) => mutate("Created", () => projects.create({ label })),
    rename: (id: string, label: string) => mutate("Renamed", () => projects.rename(id, label)),
    duplicate: (id: string, label: string) => mutate("Duplicated", () => projects.duplicate(id, label)),
    remove: (id: string) => mutate("Deleted", async () => {
      await projects.remove(id);
      setCurrent(projects.currentId());
    }),
    exportBundle: projects.exportBundle
      ? (id: string) => mutate("Exported", () => projects.exportBundle!(id))
      : undefined,
    importBundle: projects.importBundle
      ? () => mutate("Imported", () => projects.importBundle!())
      : undefined,
    exportProject: projects.exportProject
      ? (id: string) => mutate("Exported project", () => projects.exportProject!(id))
      : undefined,
    importProject: projects.importProject
      ? () => mutate("Imported project", () => projects.importProject!())
      : undefined,
  };
}

export type ProjectsApi = ReturnType<typeof useProjects>;
