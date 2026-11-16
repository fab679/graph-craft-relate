/** Saved scenes/perspectives (ids + positions + view state), link copy, PNG/SVG/JSON export. */
import { useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { GraphCanvasHandle, LayoutKind } from "@graph-craft/canvas";
import type { SceneHistoryEntry } from "./useScene";
import type { Scene } from "../app/constants";
import { SCENE_FILE_EXT } from "../files/files";
import { filterSnapshot } from "../lib/snapshot";
import type { GNode, Storage } from "../store";
import type { FileSystem } from "../files/files";

export type SceneViewState = {
  layout: LayoutKind;
  basemap: boolean;
  hops: number;
  hideOthers: boolean;
  hiddenTypes: string[];
  hiddenRel: string[];
  style: Record<string, unknown>;
  relStyle: Record<string, { color?: string }>;
  groups: unknown[];
  collapsed: Record<string, { x: number; y: number }>;
  groupVis: Record<string, string>;
  view?: { x: number; y: number; k: number };
  selection?: string[];
  time?: { on: boolean; key: string; from: number; to: number };
  pathRel?: string[];
  notes?: string;
  annotations?: Record<string, string>;
  analysis?: { kind: string; params?: Record<string, unknown>; info?: string; at?: number; stats?: Record<string, unknown>; limitations?: string[]; result?: unknown };
};

/** Scene-file export toggles (the export modal); everything else always rides along. */
export interface SceneExportOpts {
  positions: boolean;
  view: boolean;
  styles: boolean;
  groups: boolean;
  /** embed node props + edge facets (sensitive: off by default) */
  props: boolean;
  /** when props is on: only these keys travel (absent = all) */
  nodeProps?: string[];
  edgeProps?: string[];
}

export function useScenes(p: {
  graph: RefObject<GraphCanvasHandle | null>;
  pos: RefObject<Map<string, GNode>>;
  ids: string[];
  commit: (next: string[]) => void;
  setPast: Dispatch<SetStateAction<SceneHistoryEntry[]>>;
  setFuture: Dispatch<SetStateAction<SceneHistoryEntry[]>>;
  setIds: Dispatch<SetStateAction<string[]>>;
  fit: () => void;
  setMsg: (m: string) => void;
  storage: Storage;
  fs?: FileSystem;
  getViewState: () => SceneViewState;
  applyViewState: (s: Scene) => void;
  /** pending import snapshot, consumed one-shot by hydration */
  snapshotRef?: RefObject<Scene["snapshot"] | null>;
  /** current canvas data for the optional props snapshot */
  getSnapshot?: () => NonNullable<Scene["snapshot"]>;
}) {
  const [sceneList, setSceneList] = useState<Scene[]>(() => p.storage.load("scenes", []));
  const [sceneName, setSceneName] = useState("");
  const saveScenes = (scenes: Scene[]) => p.storage.save("scenes", scenes);

  const download = (blob: Blob, name: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const exportPNG = async () => {
    const b = await p.graph.current?.exportPNG();
    if (!b) return p.setMsg("PNG unavailable: cross-origin images taint the canvas");
    download(b, `bloom-${Date.now()}.png`);
    p.setMsg("PNG exported");
  };
  const exportSVG = () => {
    const s = p.graph.current?.exportSVG() ?? "";
    if (!s) return p.setMsg("Nothing to export");
    download(new Blob([s], { type: "image/svg+xml" }), `bloom-${Date.now()}.svg`);
    p.setMsg("SVG exported");
  };
  const exportPerspective = async (opts?: SceneExportOpts, fileName?: string) => {
    if (!p.ids.length) return p.setMsg("Nothing to export");
    const o: SceneExportOpts = opts ?? { positions: true, view: true, styles: true, groups: true, props: false };
    const name = (fileName ?? sceneName).trim() || "scene";
    const pos = o.positions ? p.graph.current?.getPositions(p.ids) ?? {} : {};
    const vs = p.getViewState();
    const s: Scene = {
      version: 3, name, ids: p.ids,
      pos: Object.fromEntries(p.ids.filter((i) => pos[i]).map((i) => [i, [pos[i].x, pos[i].y]])),
      ...(o.view ? { view: vs.view } : {}),
      ...(o.styles ? {
        layout: vs.layout, basemap: vs.basemap, hops: vs.hops, hideOthers: vs.hideOthers,
        hiddenTypes: vs.hiddenTypes, hiddenRel: vs.hiddenRel, style: vs.style, relStyle: vs.relStyle,
      } : {}),
      ...(o.groups ? { groups: vs.groups as unknown[], collapsed: vs.collapsed, groupVis: vs.groupVis as unknown as Record<string, string> } : {}),
      selection: vs.selection,
      time: vs.time,
      pathRel: vs.pathRel,
      notes: vs.notes,
      annotations: vs.annotations,
      analysis: vs.analysis as Scene["analysis"],
      ...(o.props && p.getSnapshot
        ? { snapshot: o.nodeProps || o.edgeProps ? filterSnapshot(p.getSnapshot(), o.nodeProps ?? [], o.edgeProps ?? []) : p.getSnapshot() }
        : {}),
    };
    const text = JSON.stringify(s, null, 2);
    if (p.fs) {
      try {
        p.setMsg("Choose where to save the scene…");
        const path = await p.fs.saveFile("Save scene", `${name.replace(/[^a-z0-9_-]+/gi, "_")}${SCENE_FILE_EXT}`, [
          { name: "Graph Craft scene", extensions: ["graphcraftrelate"] },
        ]);
        if (!path) { p.setMsg("Save cancelled"); return; }
        await p.fs.writeText(path, text);
        p.setMsg(`Scene saved to ${path}`);
        return;
      } catch (e) {
        p.setMsg(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
    }
    download(new Blob([text], { type: "application/json" }), `${name.replace(/[^a-z0-9_-]+/gi, "_")}${SCENE_FILE_EXT}`);
    p.setMsg("Scene exported");
  };
  const importPerspective = async (file: File, mode: "replace" | "merge" = "replace") => {
    try {
      const text = await file.text();
      const s = JSON.parse(text) as Scene;
      if (!s || typeof s !== "object") throw new Error("Invalid scene file");
      if (!Array.isArray(s.ids)) throw new Error("Invalid scene file (missing ids)");
      if (s.pos && typeof s.pos !== "object") throw new Error("Invalid scene file (bad positions)");
      if (s.version && s.version !== 1 && s.version !== 2 && s.version !== 3) p.setMsg(`Importing scene version ${s.version} (best-effort)`);
      const safeName = s.name || file.name.replace(/\.graphcraftrelate$|\.perspective\.json$|\.json$/i, "");
      if (mode === "merge") {
        const merged: Scene = {
          ...s,
          ids: [...new Set([...(p.ids || []), ...(s.ids || [])])],
          pos: {
            ...(s.pos || {}),
            ...Object.fromEntries(
              Object.entries(p.graph.current?.getPositions(p.ids) || {}).map(([id, pt]: [string, any]) => [
                id,
                Array.isArray(pt) ? [pt[0], pt[1]] as [number, number] : [pt.x, pt.y] as [number, number],
              ]),
            ),
          },
          notes: [s.notes, p.getViewState?.().notes].filter(Boolean).join("\n---\n") || s.notes,
          name: safeName,
        };
        loadScene(merged);
        p.setMsg(`Merged scene “${merged.name}”`);
      } else {
        loadScene({ ...s, name: safeName });
        p.setMsg(`Loaded scene “${safeName}”`);
      }
    } catch (e) {
      p.setMsg(e instanceof Error ? `Import failed: ${e.message}` : "Import failed");
    }
  };
  const link = () => {
    const u = `${location.origin}${location.pathname}?ids=${p.ids.join(",")}`;
    navigator.clipboard?.writeText(u);
    p.setMsg("Link to this scene copied");
  };
  const loadScene = (s: Scene) => {
    setSceneName(s.name);
    Object.entries(s.pos || {}).forEach(([id, [x, y]]) => p.pos.current?.set(id, { id, cat: "Node", props: {}, x, y }));
    // Clear any old snapshot before the empty-scene flush; the new one must
    // survive until the imported ids are set, otherwise a project whose DB
    // lacks those ids hydrates bare ids instead of the file's snapshot.
    if (p.snapshotRef) p.snapshotRef.current = null;
    p.applyViewState(s);
    // drop first so the engine re-adds every node at its saved position
    p.setPast((past) => [...past, { ids: p.ids, drafts: null }]); p.setFuture([]);
    p.setIds([]);
    setTimeout(() => {
      if (p.snapshotRef) p.snapshotRef.current = s.snapshot ?? null;
      p.setIds(s.ids || []);
      if (s.layout) p.graph.current?.applyLayout(s.layout as LayoutKind);
      setTimeout(() => {
        if (s.view && typeof s.view.k === "number") p.graph.current?.setView(s.view);
        else p.fit();
        if (Array.isArray(s.selection) && s.selection.length) p.graph.current?.setSelection(s.selection);
      }, 40);
    }, 50);
  };
  /** Build the perspective object for the current scene (no side effects). */
  const buildScene = (nameArg?: string): Scene => {
    const name = (nameArg ?? sceneName).trim() || `Scene ${sceneList.length + 1}`;
    const pos = p.graph.current?.getPositions(p.ids) ?? {};
    const vs = p.getViewState();
    return {
      version: 2, name, ids: p.ids,
      pos: Object.fromEntries(p.ids.filter((i) => pos[i]).map((i) => [i, [pos[i].x, pos[i].y]])),
      ...vs,
    };
  };
  const saveScene = (nameArg?: unknown) => {
    // React passes the click event when this is used directly as onClick;
    // only a real string is a scene name.
    const s = buildScene(typeof nameArg === "string" ? nameArg : undefined);
    const next = [...sceneList.filter((x) => x.name !== s.name), s];
    setSceneList(next); saveScenes(next); setSceneName(""); p.setMsg(`Saved “${s.name}”`);
    return { saved: s.name, nodes: s.ids.length };
  };
  const getScene = (name: string): Scene | null => sceneList.find((x) => x.name === name) ?? null;
  const deleteScene = (name: string): number => {
    const next = sceneList.filter((x) => x.name !== name);
    setSceneList(next); saveScenes(next);
    return next.length;
  };

  return {
    sceneList, setSceneList, sceneName, setSceneName, saveScenes,
    buildScene, saveScene, getScene, deleteScene, loadScene, link,
    exportPNG, exportSVG, exportPerspective, importPerspective,
  };
}

export type ScenesApi = ReturnType<typeof useScenes>;
