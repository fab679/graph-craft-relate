/**
 * Imperative explorer commands: selection helpers, schema/apply, context-menu
 * actions, node/edge deletion, and the global action dispatcher.
 * Kept separate from Explorer.tsx to keep files small and concerns clear.
 */
import { useCallback, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { GROUP_PREFIX, type Ctx } from "./constants";
import { edgeKeyOf, type GraphStore } from "../store";
import type { ConfirmOptions } from "../ui/ConfirmDialog";

export function useExplorerCommands(p: {
  store: GraphStore;
  scene: any;
  derived: any;
  draftState: any;
  groups: any;
  algo: any;
  drafts: any;
  scenesApi: any;
  sel: Set<string>;
  ids: string[];
  nodes: any[];
  links: any[];
  v: any;
  setCtx: Dispatch<SetStateAction<Ctx | null>>;
  askConfirm: (o: ConfirmOptions) => void;
  setImportOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { store, scene, derived, draftState, groups, algo, drafts, scenesApi, sel, ids, nodes, setCtx, askConfirm } = p;

  const selectIds = useCallback((list: string[]) => scene.setSel(new Set(list)), [scene]);

  const selectNeighbours = useCallback(() => {
    const base = sel.size ? [...sel] : scene.selected ? [scene.selected.id] : [];
    const out = new Set(base);
    for (const id of base) {
      const i = derived.lite.ids.indexOf(id);
      if (i >= 0) for (const [nb] of derived.lite.und[i]) out.add(derived.lite.ids[nb]);
    }
    selectIds([...out].filter((id) => !id.startsWith(GROUP_PREFIX)));
  }, [sel, scene.selected, derived.lite, selectIds]);

  const invertSel = useCallback(
    () => selectIds(derived.lite.ids.filter((id: string) => !sel.has(id) && !id.startsWith(GROUP_PREFIX))),
    [derived.lite.ids, sel, selectIds],
  );

  const applySchema = useCallback(async (stmts: string[], what: string) => {
    scene.setMsg(`Updating schema (${what})…`);
    try {
      await store.applySchema(stmts, what);
      scene.setV(await store.loadSchema());
      scene.setMsg(`Schema updated (${what}) — reindexing in the background`);
    } catch (err) {
      scene.setMsg(err instanceof Error ? `Schema update failed: ${err.message}` : "Schema update failed");
    }
  }, [store, scene]);

  const saveAlgoGroups = useCallback(() => {
    const fresh = algo.saveAlgoGroups();
    if (fresh) groups.setGroups((gs: any[]) => [...gs, ...fresh]);
  }, [algo, groups]);
  const saveAlgoGroupAt = useCallback((index: number) => {
    const fresh = algo.saveAlgoGroupAt(index);
    if (fresh) groups.setGroups((gs: any[]) => [...gs, fresh]);
  }, [algo, groups]);

  const openCtxAt = useCallback((x: number, y: number, id?: string, edgeId?: string | null) => {
    if (id && !sel.has(id)) scene.setSel(new Set([id]));
    const ed = !id && edgeId ? derived.edgeById.get(edgeId) : undefined;
    setCtx({ x, y, id, edge: ed ? { source: ed.source, target: ed.target, pred: ed.label ?? "" } : undefined });
    if (id && p.v && !id.startsWith(GROUP_PREFIX) && !store.isTempId(id)) {
      store.inspect(id).then((d: any) => setCtx((c) => (c && c.id === id ? { ...c, groups: d?.groups } : c)));
    } else if (id && store.isTempId(id)) {
      setCtx((c) => (c && c.id === id ? { ...c, groups: [] } : c));
    }
  }, [sel, scene, derived.edgeById, setCtx, p.v, store]);

  /** Delete without a dialog; callers must have validated the confirmation. */
  const deleteNodeNow = useCallback(async (id: string): Promise<{ deleted: string }> => {
    const node = nodes.find((n) => n.id === id);
    const name = node ? derived.caption(node) : id;
    if (store.isTempId(id)) {
      draftState.setAddedNodes((a: any[]) => a.filter((n) => n.id !== id));
      draftState.setAddedEdges((e: any[]) => e.filter((x) => x.source !== id && x.target !== id));
      scene.commit(ids.filter((i) => i !== id));
      scene.setSel(new Set());
      scene.setMsg(`Removed ${name} (was never synced)`);
      return { deleted: name };
    }
    scene.setMsg("Deleting…");
    try {
      await store.deleteNode(id);
      draftState.setNodeEdits((e: Record<string, any>) => { const { [id]: _, ...rest } = e; return rest; });
      draftState.setEdgeEdits((e: Record<string, any>) => Object.fromEntries(Object.entries(e).filter(([, x]: any) => x.source !== id && x.target !== id)));
      draftState.setAddedEdges((e: any[]) => e.filter((x) => x.source !== id && x.target !== id));
      groups.setGroups((gs: any[]) => gs.map((g) => ({ ...g, nodeIds: g.nodeIds.filter((x: string) => x !== id) })));
      scene.commit(ids.filter((i) => i !== id));
      scene.setSel(new Set());
      if (scene.insp?.node.id === id) scene.setInsp(null);
      scene.setMsg(`Deleted ${name}`);
      return { deleted: name };
    } catch (err) {
      const msg = err instanceof Error ? `Delete failed: ${err.message}` : "Delete failed";
      scene.setMsg(msg);
      throw new Error(msg);
    }
  }, [nodes, derived, store, draftState, scene, ids, groups]);

  const deleteNode = useCallback((id: string) => {
    const node = nodes.find((n) => n.id === id);
    const name = node ? derived.caption(node) : id;
    if (store.isTempId(id)) {
      void deleteNodeNow(id);
      return;
    }
    askConfirm({
      title: `Delete ${name}?`,
      message: `This permanently removes the node and its relationships from ${store.displayName}. This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
      onConfirm: () => void deleteNodeNow(id).catch(() => {}),
    });
  }, [nodes, derived, store, deleteNodeNow, askConfirm]);

  const deleteNodesNow = useCallback(async (list: string[]): Promise<{ deleted: number; failed: { id: string; error: string }[] }> => {
    const unique = [...new Set(list)].filter((id) => id && !id.startsWith(GROUP_PREFIX));
    if (!unique.length) return { deleted: 0, failed: [] };
    const temp = unique.filter((id) => store.isTempId(id));
    const real = unique.filter((id) => !store.isTempId(id));
    if (temp.length) {
      const drop = new Set(temp);
      draftState.setAddedNodes((a: any[]) => a.filter((n) => !drop.has(n.id)));
      draftState.setAddedEdges((e: any[]) => e.filter((x) => !drop.has(x.source) && !drop.has(x.target)));
    }
    const failed: { id: string; error: string }[] = [];
    for (const id of real) {
      try { await store.deleteNode(id); }
      catch (e) { failed.push({ id, error: e instanceof Error ? e.message : String(e) }); }
    }
    const gone = new Set([...temp, ...real.filter((id) => !failed.some((f) => f.id === id))]);
    draftState.setNodeEdits((e: Record<string, any>) => Object.fromEntries(Object.entries(e).filter(([id]) => !gone.has(id))));
    draftState.setEdgeEdits((e: Record<string, any>) => Object.fromEntries(Object.entries(e).filter(([, x]: any) => !gone.has(x.source) && !gone.has(x.target))));
    draftState.setAddedEdges((e: any[]) => e.filter((x) => !gone.has(x.source) && !gone.has(x.target)));
    groups.setGroups((gs: any[]) => gs.map((g) => ({ ...g, nodeIds: g.nodeIds.filter((x: string) => !gone.has(x)) })));
    scene.commit(ids.filter((i) => !gone.has(i)));
    scene.setSel(new Set());
    if (scene.insp && gone.has(scene.insp.node.id)) scene.setInsp(null);
    scene.setMsg(`Deleted ${gone.size} node${gone.size === 1 ? "" : "s"}${failed.length ? `; ${failed.length} failed` : ""}`);
    return { deleted: gone.size, failed };
  }, [store, draftState, scene, ids, groups]);

  const deleteNodes = useCallback((list: string[]) => {
    const clean = [...new Set(list)].filter((id) => id && !id.startsWith(GROUP_PREFIX));
    if (!clean.length) return;
    askConfirm({
      title: `Delete ${clean.length} selected node${clean.length === 1 ? "" : "s"}?`,
      message: `This permanently removes the selected node${clean.length === 1 ? "" : "s"} and every relationship attached to them from ${store.displayName}. This cannot be undone.`,
      confirmLabel: "Delete permanently",
      danger: true,
      onConfirm: () => void deleteNodesNow(clean).catch(() => {}),
    });
  }, [deleteNodesNow, askConfirm, store.displayName]);

  const deleteEdgesNow = useCallback(async (list: { source: string; target: string; pred: string }[]): Promise<{ deleted: number; failed: { edge: string; error: string }[] }> => {
    const failed: { edge: string; error: string }[] = [];
    let deleted = 0;
    for (const e of list) {
      const isLocal = draftState.addedEdges.some((x: any) => x.source === e.source && x.target === e.target && x.pred === e.pred);
      if (isLocal) {
        draftState.setAddedEdges((xs: any[]) => xs.filter((x) => !(x.source === e.source && x.target === e.target && x.pred === e.pred)));
        deleted++;
        continue;
      }
      try { await store.deleteEdge(e.source, e.target, e.pred); deleted++; }
      catch (err) { failed.push({ edge: `${e.source} → ${e.target} (${e.pred})`, error: err instanceof Error ? err.message : String(err) }); }
    }
    draftState.setEdgeEdits((m: Record<string, any>) => Object.fromEntries(Object.entries(m).filter(([k]) => !list.some((e) => k === edgeKeyOf(e.source, e.target, e.pred)))));
    scene.setIds([...ids]);
    scene.setMsg(`Deleted ${deleted} relationship${deleted === 1 ? "" : "s"}${failed.length ? `; ${failed.length} failed` : ""}`);
    return { deleted, failed };
  }, [store, draftState, scene, ids]);

  const deleteEdges = useCallback((list: { source: string; target: string; pred: string }[]) => {
    if (!list.length) return;
    askConfirm({
      title: `Delete ${list.length} selected relationship${list.length === 1 ? "" : "s"}?`,
      message: `This permanently removes the selected relationship${list.length === 1 ? "" : "s"} from ${store.displayName}. This cannot be undone.`,
      confirmLabel: "Delete permanently",
      danger: true,
      onConfirm: () => void deleteEdgesNow(list).catch(() => {}),
    });
  }, [deleteEdgesNow, askConfirm, store.displayName]);

  const deleteEdgeNow = useCallback(async (source: string, target: string, pred: string): Promise<{ deleted: string }> => {
    const isLocal = draftState.addedEdges.some((e: any) => e.source === source && e.target === target && e.pred === pred);
    const drop = () => {
      draftState.setAddedEdges((e: any[]) => e.filter((x) => !(x.source === source && x.target === target && x.pred === pred)));
      draftState.setEdgeEdits((e: Record<string, any>) => {
        const { [edgeKeyOf(source, target, pred)]: _, ...rest } = e;
        return rest;
      });
      if (scene.edgeSel?.source === source && scene.edgeSel?.target === target && scene.edgeSel?.pred === pred) scene.setEdgeSel(null);
      scene.setIds([...ids]);
    };
    if (isLocal) {
      drop();
      scene.setMsg("Removed relationship (was never synced)");
      return { deleted: `${source} → ${target} (${pred})` };
    }
    scene.setMsg("Deleting…");
    try {
      await store.deleteEdge(source, target, pred);
      drop();
      scene.setMsg(`Deleted ${pred}`);
      return { deleted: `${source} → ${target} (${pred})` };
    } catch (err) {
      const msg = err instanceof Error ? `Delete failed: ${err.message}` : "Delete failed";
      scene.setMsg(msg);
      throw new Error(msg);
    }
  }, [draftState, scene, ids, store]);

  const deleteEdge = useCallback((source: string, target: string, pred: string) => {
    const isLocal = draftState.addedEdges.some((e: any) => e.source === source && e.target === target && e.pred === pred);
    if (isLocal) { void deleteEdgeNow(source, target, pred); return; }
    askConfirm({
      title: `Delete ${pred}?`,
      message: `This permanently removes ${derived.label(source)} → ${derived.label(target)} from ${store.displayName}. This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
      onConfirm: () => void deleteEdgeNow(source, target, pred).catch(() => {}),
    });
  }, [draftState, derived, store, deleteEdgeNow, askConfirm]);

  const syncRef = useRef(drafts.sync) as MutableRefObject<() => void>;
  syncRef.current = drafts.sync;

  const act = useCallback((a: string) => {
    const s = [...sel].filter((id) => !id.startsWith(GROUP_PREFIX));
    if (a === "Clear Scene") {
      if (drafts.dirtyCount > 0) {
        const n = drafts.dirtyCount;
        askConfirm({
          title: "Unsynced changes",
          message: `Sync ${n} change${n === 1 ? "" : "s"} to the database before clearing the scene?`,
          confirmLabel: "Sync + clear",
          cancelLabel: "Keep editing",
          altLabel: "Discard + clear",
          onConfirm: () => drafts.syncThen(() => scene.commit([])),
          onAlt: () => { drafts.discardDraftNow(); scene.commit([]); },
        });
      } else scene.commit([]);
    }
    else if (a === "Undo") scene.undo();
    else if (a === "Redo") scene.redo();
    else if (a === "Inspect") s.length ? scene.openInspector(s[0]) : scene.setMsg("Select a node to inspect");
    else if (a === "Expand selection") scene.expand(s);
    else if (a === "Select related nodes") scene.related();
    else if (a === "Shortest path") scene.findPath();
    else if (a === "Dismiss") {
      if (!s.length) scene.setMsg("Select nodes to remove");
      else scene.commit(ids.filter((i) => !sel.has(i)));
    }
    else if (a === "Dismiss others" || a === "Keep selected only") {
      if (!s.length) scene.setMsg("Select nodes to keep");
      else scene.commit(ids.filter((i) => sel.has(i)));
    }
    else if (a === "Dismiss single nodes") { const c = new Set(p.links.flatMap((l: any) => [l.source, l.target])); scene.commit(ids.filter((i) => c.has(i))); }
    else if (a === "Delete selected permanently") deleteNodes(s);
    else if (a === "Invert selection") scene.setSel(new Set(ids.filter((i) => !sel.has(i))));
    else if (a === "Select all") scene.setSel(new Set(ids));
    else if (a === "Fit to selection") scene.fitSelection();
    else if (a === "Refresh Data") scene.setIds([...ids]);
    else if (a === "Copy link") scenesApi.link();
    else if (a === "Import files") p.setImportOpen(true);
    else if (a === store.syncLabel) void syncRef.current();
    setCtx(null);
  }, [sel, scene, ids, p.links, scenesApi, store.syncLabel, p.setImportOpen, setCtx, drafts, askConfirm, deleteNodes]);

  const actRef = useRef(act) as MutableRefObject<(a: string) => void>;
  actRef.current = act;

  return {
    selectIds, selectNeighbours, invertSel, applySchema, saveAlgoGroups, saveAlgoGroupAt,
    openCtxAt, deleteNode, deleteNodeNow, deleteNodes, deleteNodesNow, deleteEdge, deleteEdgeNow, deleteEdges, deleteEdgesNow, act, actRef, syncRef,
  };
}
