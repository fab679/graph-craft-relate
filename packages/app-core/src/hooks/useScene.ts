/**
 * Scene state: schema, visible ids + undo/redo, hydrated nodes/links,
 * selection, inspector, status message, and the graph/scene refs.
 */
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { GraphCanvasHandle } from "@graph-craft/canvas";
import type { EdgeEdit, GLink, GNode, GraphStore, Inspection, NodeEdit, SchemaView, Storage } from "../store";
import type { Scene } from "../app/constants";
import { strVal } from "../store";
import { GROUP_PREFIX, MAX_SCENE_NODES } from "../app/constants";
import type { Pattern } from "../search/parse";

export interface DraftLists {
  addedNodes: GNode[];
  addedEdges: GLink[];
}

export interface DraftSnapshot {
  addedNodes: GNode[];
  addedEdges: GLink[];
  nodeEdits: Record<string, NodeEdit>;
  edgeEdits: Record<string, EdgeEdit>;
  propTypes: Record<string, string>;
}

export interface SceneHistoryEntry {
  ids: string[];
  /** drafts before the op (null = leave drafts untouched) */
  drafts: DraftSnapshot | null;
}

interface DraftHistory {
  addedNodes: GNode[];
  addedEdges: GLink[];
  nodeEdits: Record<string, NodeEdit>;
  edgeEdits: Record<string, EdgeEdit>;
  propTypes: Record<string, string>;
  setAddedNodes: Dispatch<SetStateAction<GNode[]>>;
  setAddedEdges: Dispatch<SetStateAction<GLink[]>>;
  setNodeEdits: Dispatch<SetStateAction<Record<string, NodeEdit>>>;
  setEdgeEdits: Dispatch<SetStateAction<Record<string, EdgeEdit>>>;
  setPropTypes: Dispatch<SetStateAction<Record<string, string>>>;
}

export function useScene(store: GraphStore, storage: Storage, drafts: DraftLists & Partial<DraftHistory>) {
  const [v, setV] = useState<SchemaView | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [past, setPast] = useState<SceneHistoryEntry[]>([]);
  const [future, setFuture] = useState<SceneHistoryEntry[]>([]);
  const [nodes, setNodes] = useState<GNode[]>([]);
  const [links, setLinks] = useState<GLink[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<{ id: string; label: string; type: string } | null>(null);
  const [msg, setMsg] = useState("Connecting…");
  const [insp, setInsp] = useState<Inspection | null>(null);
  const [edgeSel, setEdgeSel] = useState<{ source: string; target: string; pred: string } | null>(null);
  const [inspAt, setInspAt] = useState<{ x: number; y: number } | null>(null);
  const [edgeAt, setEdgeAt] = useState<{ x: number; y: number } | null>(null);
  const [cfg, setCfg] = useState(() => {
    const cur = storage.load("cfg", { limit: 1000, per: 15 });
    // Old releases defaulted to 100. Bump that old default once; an explicit
    // lower value after this migration is preserved.
    if (storage.loadRaw("cfg-limit-1000") !== "1") {
      if (cur.limit === 100) cur.limit = 1000;
      storage.saveRaw("cfg-limit-1000", "1");
      storage.save("cfg", cur);
    }
    return cur;
  });

  const graph = useRef<GraphCanvasHandle>(null);
  const sceneRef = useRef<HTMLElement | null>(null);
  const pos = useRef(new Map<string, GNode>());
  /** embedded import snapshot, consumed one-shot by the next hydration */
  const snapshotRef = useRef<Scene["snapshot"] | null>(null);
  const [posVer, setPosVer] = useState(0);
  const zoomK = useRef(1);

  /** client coords -> clamped scene-relative anchor for the floating detail card */
  const toScene = (c: { x: number; y: number }) => {
    const r = sceneRef.current?.getBoundingClientRect();
    if (!r) return null;
    return {
      x: Math.max(8, Math.min(r.width - 388, c.x - r.left + 16)),
      y: Math.max(8, Math.min(r.height - 248, c.y - r.top - 40)),
    };
  };

  useEffect(() => storage.save("cfg", cfg), [cfg, storage]);
  useEffect(() => {
    if (!v) return;
    const realIds = ids.filter((id) => !store.isTempId(id));
    const localNodes = drafts.addedNodes.filter((n) => ids.includes(n.id));
    const localLinks = drafts.addedEdges.filter((l) => ids.includes(l.source) && ids.includes(l.target));
    for (const n of localNodes) if (!pos.current.has(n.id)) pos.current.set(n.id, n);
    const snap = snapshotRef.current;
    snapshotRef.current = null;
    const snapNodes = new Map((snap?.nodes ?? []).map((n) => [n.id, n]));
    store.hydrate(realIds).then(({ nodes: ns, links: ls }) => {
      const out = ns.map((n) => {
        const sn = snapNodes.get(n.id);
        const props = { ...(sn?.props ?? {}), ...n.props };
        const cat = n.cat || sn?.cat || "Node";
        const labels = n.labels ?? sn?.labels;
        const o = pos.current.get(n.id);
        if (o) { o.props = props; o.cat = cat; if (labels) o.labels = labels; return o; }
        const nn = { ...n, props, cat, labels };
        pos.current.set(n.id, nn);
        return nn;
      });
      // materialize snapshot ids the database lacks (shared scenes, foreign stores)
      const have = new Set(out.map((n) => n.id));
      for (const id of ids) {
        if (have.has(id) || store.isTempId(id)) continue;
        const sn = snapNodes.get(id);
        if (!sn) continue;
        const o = pos.current.get(id);
        if (o) { o.props = { ...(sn.props as Record<string, any>) }; o.cat = sn.cat; if (sn.labels) o.labels = sn.labels; out.push(o); }
        else {
          const gnode: GNode = { id, cat: sn.cat, labels: sn.labels, props: { ...(sn.props as Record<string, any>) } };
          pos.current.set(id, gnode);
          out.push(gnode);
        }
        have.add(id);
      }
      const mergedLinks = [...ls];
      for (const e of snap?.edges ?? []) {
        if (!ids.includes(e.source) || !ids.includes(e.target)) continue;
        if (mergedLinks.some((l) => l.source === e.source && l.target === e.target && l.pred === e.pred)) continue;
        mergedLinks.push({ source: e.source, target: e.target, pred: e.pred, facets: e.facets as Record<string, any> | undefined });
      }
      setNodes([...out, ...localNodes]); setLinks([...mergedLinks, ...localLinks]); setSel((s) => new Set([...s].filter((i) => ids.includes(i))));
    }).catch((e) => setMsg(e.message));
  }, [ids, v, drafts.addedNodes, drafts.addedEdges, store]); // eslint-disable-line react-hooks/exhaustive-deps
  // programmatic selection never echoes back, so syncing state -> engine is loop-free
  useEffect(() => { graph.current?.setSelection([...sel]); }, [sel]);

  /* --------------------------------------------------------------- actions */
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const snapDrafts = (): DraftSnapshot | null => {
    const d = draftsRef.current;
    if (!d.setAddedNodes) return null;
    return {
      addedNodes: [...d.addedNodes], addedEdges: [...d.addedEdges],
      nodeEdits: { ...(d.nodeEdits ?? {}) }, edgeEdits: { ...(d.edgeEdits ?? {}) },
      propTypes: { ...(d.propTypes ?? {}) },
    };
  };
  const restoreDrafts = (s: DraftSnapshot | null) => {
    if (!s) return;
    const d = draftsRef.current;
    d.setAddedNodes?.([...s.addedNodes]);
    d.setAddedEdges?.([...s.addedEdges]);
    d.setNodeEdits?.({ ...s.nodeEdits });
    d.setEdgeEdits?.({ ...s.edgeEdits });
    d.setPropTypes?.({ ...s.propTypes });
  };
  const commit = (next: string[]) => { setPast((p) => [...p, { ids, drafts: snapDrafts() }]); setFuture([]); setIds(next); };
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [{ ids, drafts: snapDrafts() }, ...f]);
    const e = past[past.length - 1];
    setIds(e.ids);
    restoreDrafts(e.drafts);
    setPast(past.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, { ids, drafts: snapDrafts() }]);
    const e = future[0];
    setIds(e.ids);
    restoreDrafts(e.drafts);
    setFuture(future.slice(1));
  };
  const fit = () => graph.current?.fit();
  const show = (f: Iterable<string>, select = false) => {
    const add = [...f]; commit([...new Set([...ids, ...add])].slice(0, Math.min(cfg.limit, MAX_SCENE_NODES))); if (select) setSel(new Set(add)); fit();
  };
  const zoom = (f: number) => { zoomK.current = Math.min(8, Math.max(0.05, zoomK.current * f)); graph.current?.setZoom(zoomK.current); };
  const fitSelection = () => {
    const s = [...sel];
    if (!s.length) return fit();
    const pts = Object.values(graph.current?.getPositions(s) ?? {});
    if (!pts.length) return;
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    graph.current?.fitRect(x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0);
  };

  const runPatterns = useCallback(async (ps: Pattern[]): Promise<string[]> => {
    if (!v) return [];
    setMsg("Searching…");
    try {
      const found = await store.search(ps, cfg.limit);
      if (!found.length) { setMsg("No matches"); return []; }
      show(new Set(found));
      setMsg(`${found.length} nodes matched${ps.length > 1 ? ` · ${ps.length} patterns` : ""}`);
      return found;
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Search failed");
      return [];
    }
  }, [v, cfg.limit, ids, store]); // eslint-disable-line react-hooks/exhaustive-deps
  const runSample = useCallback(async (): Promise<string[]> => {
    setMsg("Loading…");
    let found = await store.sample(40);
    if (!found.length && store.seedSample) {
      setMsg("Loading sample graph…");
      await store.seedSample();
      setV(await store.loadSchema());
      found = await store.sample(40);
    }
    show(found);
    setMsg(found.length ? "Showing a sample of the graph" : "No matches");
    return found;
  }, [ids, store]); // eslint-disable-line react-hooks/exhaustive-deps

  const expand = async (list: string[], only?: { pred: string; back: boolean }) => {
    const clean = list.filter((i) => !i.startsWith(GROUP_PREFIX) && !store.isTempId(i));
    if (!v || !clean.length) return;
    const all = new Set(ids); (await Promise.all(clean.map((i) => store.neighbors(i, cfg.per, only)))).flat().forEach((i) => all.add(i));
    commit([...all].slice(0, Math.min(cfg.limit, MAX_SCENE_NODES))); fit();
  };
  const openInspector = async (id: string, at?: { x: number; y: number }) => {
    if (!v || id.startsWith(GROUP_PREFIX)) return;
    setEdgeSel(null);
    if (at) {
      const anchor = toScene(at);
      if (anchor) setInspAt(anchor);
    }
    if (store.isTempId(id)) {
      const node = nodes.find((n) => n.id === id);
      if (node) setInsp({ node, groups: [] });
      return;
    }
    setInsp(await store.inspect(id));
  };
  const openEdgePanel = (e: { source: string; target: string; pred: string }, at?: { x: number; y: number }) => {
    setEdgeSel(e);
    setInsp(null);
    if (at) {
      const anchor = toScene(at);
      if (anchor) setEdgeAt(anchor);
    }
  };
  const closeInspector = () => setInsp(null);
  const openSearch = useCallback(() => {
    setTimeout(() => document.querySelector<HTMLInputElement>(".search .bar input")?.focus(), 60);
  }, []);
  const copyVal = (val: unknown) => {
    const done = navigator.clipboard?.writeText(strVal(val));
    if (done) done.then(() => setMsg("Value copied"), () => setMsg("Copy failed"));
    else setMsg("Copy unavailable");
  };
  const findPath = async () => {
    const s = [...sel].filter((id) => !id.startsWith(GROUP_PREFIX)); if (!v) return;
    if (s.some((id) => store.isTempId(id))) return setMsg("Save new nodes before finding paths");
    if (s.length !== 2) return setMsg("Select exactly two nodes to find the shortest path");
    const p = await store.shortest(s[0], s[1]);
    if (!p.length) return setMsg("No path within 20 hops");
    show(p, true); setMsg(`Shortest path: ${p.length} nodes`);
  };
  const related = () => { const o = new Set(sel); links.forEach((l) => { if (sel.has(l.source)) o.add(l.target); if (sel.has(l.target)) o.add(l.source); }); setSel(new Set([...o].filter((id) => !id.startsWith(GROUP_PREFIX)))); };

  return {
    v, setV, ids, setIds, past, future, setPast, setFuture, nodes, setNodes, links, setLinks,
    sel, setSel, selected, setSelected, msg, setMsg, cfg, setCfg,
    insp, setInsp, edgeSel, setEdgeSel, inspAt, edgeAt,
    graph, sceneRef, pos, posVer, setPosVer, snapshotRef,
    commit, undo, redo, fit, fitSelection, zoom, show,
    runPatterns, runSample, expand, openInspector, openEdgePanel, closeInspector,
    openSearch, copyVal, findPath, related,
  };
}

export type SceneApi = ReturnType<typeof useScene>;
