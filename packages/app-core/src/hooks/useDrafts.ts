/**
 * Unsynced work: added nodes/edges, property/facet edits, the save pill,
 * schema review and the sync itself.
 */
import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { GroupInput } from "@graph-craft/canvas";
import type { NewNodePayload } from "../components/NodeCreator";
import type { CreateNodeInput } from "../canvasCommands";
import type { ConfirmOptions } from "../ui/ConfirmDialog";
import type { SceneHistoryEntry } from "./useScene";
import type { Scene } from "../app/constants";
import { buildSchemaDraft, edgeKeyOf, parseTypedValue, parseValue, validSchemaName, type EdgeEdit, type GLink, type GNode, type GraphStore, type Inspection, type NodeEdit, type SchemaDraft, type SchemaView, type Storage } from "../store";
import { EDGE } from "../store";
import { MAX_SCENE_NODES } from "../app/constants";

export interface BulkNodeInput {
  key?: string;
  type: string;
  label?: string;
  props?: Record<string, unknown>;
  x?: number;
  y?: number;
}

export interface BulkEdgeInput {
  from: string;
  to: string;
  pred: string;
  facets?: Record<string, unknown>;
}

export interface BulkCreateResult {
  ok: boolean;
  error?: string;
  nodes: number;
  edges: number;
  ids: string[];
  skipped: string[];
  /** Staged objects, so a one-shot sync can pass them before React commits. */
  newNodes: GNode[];
  newEdges: GLink[];
}

/** Explicit drafts for a sync that must not wait for the next React commit. */
export interface PendingSync {
  nodes: GNode[];
  edges: GLink[];
  ids: string[];
}

/** The four draft lists with persistence (split out: the scene hydrates from them). */
export function useDraftState(storage: Storage) {
  const [addedNodes, setAddedNodes] = useState<GNode[]>(() => storage.load("draft-nodes", []));
  const [addedEdges, setAddedEdges] = useState<GLink[]>(() => storage.load("draft-edges", []));
  const [nodeEdits, setNodeEdits] = useState<Record<string, NodeEdit>>(() => storage.load("draft-nodeedits", {}));
  const [edgeEdits, setEdgeEdits] = useState<Record<string, EdgeEdit>>(() => storage.load("draft-edgeedits", {}));
  /** user-picked scalar types for new property keys (key-type-value entry) */
  const [propTypes, setPropTypes] = useState<Record<string, string>>(() => storage.load("draft-proptypes", {}));

  useEffect(() => storage.save("draft-nodes", addedNodes), [addedNodes, storage]);
  useEffect(() => storage.save("draft-edges", addedEdges), [addedEdges, storage]);
  useEffect(() => storage.save("draft-nodeedits", nodeEdits), [nodeEdits, storage]);
  useEffect(() => storage.save("draft-edgeedits", edgeEdits), [edgeEdits, storage]);
  useEffect(() => storage.save("draft-proptypes", propTypes), [propTypes, storage]);

  return { addedNodes, setAddedNodes, addedEdges, setAddedEdges, nodeEdits, setNodeEdits, edgeEdits, setEdgeEdits, propTypes, setPropTypes };
}

export type DraftStateApi = ReturnType<typeof useDraftState>;

export function useDrafts(
  store: GraphStore,
  drafts: DraftStateApi,
  p: {
    v: SchemaView | null;
    setV: (v: SchemaView) => void;
    ids: string[];
    setIds: Dispatch<SetStateAction<string[]>>;
    nodes: GNode[];
    setNodes: Dispatch<SetStateAction<GNode[]>>;
    links: GLink[];
    setLinks: Dispatch<SetStateAction<GLink[]>>;
    commit: (next: string[]) => void;
    setSel: Dispatch<SetStateAction<Set<string>>>;
    setSelected: Dispatch<SetStateAction<{ id: string; label: string; type: string } | null>>;
    setGroups: Dispatch<SetStateAction<GroupInput[]>>;
    setEnds: Dispatch<SetStateAction<{ from?: string; to?: string }>>;
    setInsp: Dispatch<SetStateAction<Inspection | null>>;
    clearAlgo: () => void;
    setPast: Dispatch<SetStateAction<SceneHistoryEntry[]>>;
    setFuture: Dispatch<SetStateAction<SceneHistoryEntry[]>>;
    sceneList: Scene[];
    saveScenes: (s: Scene[]) => void;
    setSceneList: Dispatch<SetStateAction<Scene[]>>;
    setMsg: (m: string) => void;
    edgeSel: { source: string; target: string; pred: string } | null;
    askConfirm: (o: ConfirmOptions) => void;
    pos: RefObject<Map<string, GNode>>;
  },
) {
  const { addedNodes, setAddedNodes, addedEdges, setAddedEdges, nodeEdits, setNodeEdits, edgeEdits, setEdgeEdits, setPropTypes } = drafts;
  const [newRel, setNewRel] = useState("");
  const [pendingCreate, setPendingCreate] = useState<{ x: number; y: number; wx: number; wy: number } | null>(null);
  const [schemaReview, setSchemaReview] = useState<SchemaDraft | null>(null);
  const clickPos = useRef({ x: 0, y: 0 });
  const nodeCounter = useRef(addedNodes.length + 1);
  const syncing = useRef(false);
  /** callbacks that run after the next SUCCESSFUL sync (e.g. clear/quit after sync) */
  const afterSync = useRef<(() => void)[]>([]);
  const flushAfterSync = () => {
    const q = afterSync.current;
    afterSync.current = [];
    for (const fn of q) fn();
  };

  const addNode = ({ x, y }: { x: number; y: number }) => {
    if (!p.v || pendingCreate) return;
    setPendingCreate({ ...clickPos.current, wx: x, wy: y });
  };
  /** Create a draft node from structured input (human dialog or agent). */
  const createDraftNode = (
    input: CreateNodeInput & { at: { x: number; y: number } },
  ): { ok: true; node: GNode } | { ok: false; error: string } => {
    if (!p.v) return { ok: false, error: "Schema not loaded" };
    const type = (input.type ?? "").trim();
    if (!validSchemaName(type)) return { ok: false, error: `"${type}" is not a valid type name (letters, digits, underscore)` };
    const parsed: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(input.props ?? {})) {
      const k = key.trim();
      if (!k) continue;
      if (!validSchemaName(k)) return { ok: false, error: `"${k}" is not a valid property name` };
      parsed[k] = typeof raw === "string" ? parseValue(raw) : raw;
    }
    const n = nodeCounter.current++;
    const finalLabel = (input.label ?? "").trim() || (typeof parsed.name === "string" && parsed.name) || `${type} ${n}`;
    const id = store.makeTempId(`bloom${Date.now().toString(36)}${n}`);
    const gnode: GNode = { id, cat: type, props: { ...parsed, name: finalLabel }, x: input.at.x, y: input.at.y };
    p.pos.current?.set(id, gnode);
    const rels = (input.rels ?? [])
      .filter((r) => {
        if (!r.pred || !r.target || !p.ids.includes(r.target)) return false;
        const known = p.v!.props.find((x) => x.name === r.pred);
        // Unknown predicates are new relationship types (schema review on
        // sync); known non-edge properties are rejected.
        return !known || known.type === EDGE;
      })
      .map((r) => (r.dir === "in" ? { source: r.target, target: id, pred: r.pred } : { source: id, target: r.target, pred: r.pred }));
    setAddedNodes((a) => [...a, gnode]);
    if (rels.length) setAddedEdges((e) => [...e, ...rels]);
    p.commit([...p.ids, id]);
    p.setSel(new Set([id]));
    return { ok: true, node: gnode };
  };
  const saveCreated = (d: NewNodePayload) => {
    if (!p.v || !pendingCreate) return;
    if (!validSchemaName(d.type)) return p.setMsg(`"${d.type}" is not a valid type name (letters, digits, underscore)`);
    if (!p.v.types.includes(d.type)) p.setMsg(`New type "${d.type}" — it will be created on sync`);
    const props: Record<string, unknown> = {};
    const pickedTypes: Record<string, string> = {};
    let skipped = 0;
    for (const r of d.props) {
      const k = r.key.trim();
      if (!k) continue;
      if (!validSchemaName(k)) { skipped++; continue; }
      const t = r.type ?? "";
      if (t) {
        const parsed_ = parseTypedValue(r.value, t);
        if (!parsed_.ok) return p.setMsg(`Cannot add: ${parsed_.error} for "${k}"`);
        props[k] = parsed_.value;
        pickedTypes[k] = t;
      } else {
        props[k] = parseValue(r.value);
      }
    }
    if (Object.keys(pickedTypes).length) setPropTypes((m) => ({ ...m, ...pickedTypes }));
    const r = createDraftNode({
      type: d.type, label: d.label, props, rels: d.rels,
      at: { x: pendingCreate.wx, y: pendingCreate.wy },
    });
    if (!r.ok) return p.setMsg(`Cannot add: ${r.error}`);
    setPendingCreate(null);
    p.setMsg(skipped ? `Added ${r.node.props.name} — save to sync (${skipped} invalid property names skipped)` : `Added ${r.node.props.name} — save to sync`);
  };
  const connectNodes = (source: string, target: string, predArg?: string): { ok: boolean; error?: string } => {
    if (!p.v) return { ok: false, error: "Schema not loaded" };
    // Self-loops are legal graph data (A -[KNOWS]-> A) and render as a loop
    // above the node; only collapsed groups cannot be endpoints.
    if (source.startsWith("group:") || target.startsWith("group:")) return { ok: false, error: "Groups cannot be endpoints" };
    if (!p.ids.includes(source) || !p.ids.includes(target)) return { ok: false, error: "Both nodes must be on the canvas" };
    const pred = (predArg ?? newRel).trim();
    if (!pred) {
      p.setMsg("Name the relationship first, then pick two nodes");
      document.getElementById("connect-rel-name")?.focus();
      return { ok: false, error: "Relationship name is required" };
    }
    const known = p.v.props.find((x) => x.name === pred);
    if (!validSchemaName(pred)) { p.setMsg(`"${pred}" is not a valid relationship name`); return { ok: false, error: `"${pred}" is not a valid relationship name` }; }
    if (known && known.type !== EDGE) { p.setMsg(`"${pred}" is a ${known.type} property, not a relationship`); return { ok: false, error: `"${pred}" is a ${known.type} property, not a relationship` }; }
    if (p.links.some((l) => l.source === source && l.target === target && l.pred === pred)) { p.setMsg("That relationship already exists"); return { ok: false, error: "That relationship already exists" }; }
    p.commit(p.ids);
    setAddedEdges((e) => [...e, { source, target, pred }]);
    p.setMsg(known ? `Added ${pred} — save to sync` : `New relationship "${pred}" — schema will update on sync`);
    return { ok: true };
  };

  /** Bulk draft import for agents: many nodes/edges in one call, with key
   *  references and dedupe against what is already on the canvas. */
  const bulkCreate = (input: { nodes: BulkNodeInput[]; edges?: BulkEdgeInput[]; limit?: number }): BulkCreateResult => {
    if (!p.v) return { ok: false, error: "Schema not loaded", nodes: 0, edges: 0, ids: [], skipped: [], newNodes: [], newEdges: [] };
    const skipped: string[] = [];
    const keyOf = (cat: string, props: Record<string, any>) => {
      const label = String(props.name ?? props.title ?? "").trim().toLowerCase();
      return label ? `${cat}\u0000${label}` : "";
    };
    const existing = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const n of [...p.nodes, ...addedNodes]) {
      const k = keyOf(n.cat, n.props);
      if (k) existing.set(k, n.id);
      const name = String(n.props.name ?? n.props.title ?? "").trim().toLowerCase();
      if (name) byName.set(name, n.id);
    }
    const map = new Map<string, string>();
    const nodes: GNode[] = [];
    const cap = Math.max(1, Math.min(input.limit ?? MAX_SCENE_NODES, MAX_SCENE_NODES));
    const capacity = Math.max(0, cap - p.ids.length);
    let n = nodeCounter.current;
    for (const item of input.nodes) {
      if (nodes.length >= capacity) { skipped.push("scene node cap reached"); break; }
      const type = String(item.type ?? "").trim();
      if (!validSchemaName(type)) { skipped.push(`invalid type "${type}"`); continue; }
      const props: Record<string, any> = { ...(item.props ?? {}) };
      if ((!props.name || typeof props.name !== "string") && item.label) props.name = item.label;
      if (!props.name || typeof props.name !== "string") props.name = `${type} ${n}`;
      const key = item.key?.trim();
      const k = keyOf(type, props);
      // Dedupe on category+name only: a Person and a City can share a name.
      const reuse = (key && (p.ids.includes(key) || addedNodes.some((x) => x.id === key)) ? key : undefined)
        ?? (k ? existing.get(k) : undefined);
      if (reuse) {
        map.set(key ?? String(props.name), reuse);
        map.set(String(props.name).trim().toLowerCase(), reuse);
        continue;
      }
      const id = store.makeTempId(`bloom${Date.now().toString(36)}${n++}`);
      const node: GNode = { id, cat: type, props, ...(item.x !== undefined ? { x: item.x } : {}), ...(item.y !== undefined ? { y: item.y } : {}) };
      p.pos.current?.set(id, node);
      if (key) map.set(key, id);
      map.set(String(props.name).trim().toLowerCase(), id);
      map.set(id, id);
      if (k) existing.set(k, id);
      byName.set(String(props.name).trim().toLowerCase(), id);
      nodes.push(node);
    }
    const newSet = new Set(nodes.map((x) => x.id));
    const resolve = (ref: string) =>
      map.get(ref) ?? map.get(ref.trim().toLowerCase())
      ?? byName.get(ref.trim().toLowerCase())
      ?? (p.ids.includes(ref) ? ref : undefined);
    const hasEdge = (source: string, target: string, pred: string) =>
      p.links.some((l) => l.source === source && l.target === target && l.pred === pred) ||
      addedEdges.some((e) => e.source === source && e.target === target && e.pred === pred);
    const edges: GLink[] = [];
    for (const item of input.edges ?? []) {
      const pred = String(item.pred ?? "").trim();
      if (!validSchemaName(pred)) { skipped.push(`invalid relationship "${pred}"`); continue; }
      const source = resolve(String(item.from ?? ""));
      const target = resolve(String(item.to ?? ""));
      if (!source || !target) { skipped.push(`unresolved relationship ${item.from} -[${pred}]-> ${item.to}`); continue; }
      if (hasEdge(source, target, pred)) continue;
      edges.push({ source, target, pred, ...(item.facets ? { facets: { ...item.facets } } : {}) });
    }
    nodeCounter.current = n;
    if (!nodes.length && !edges.length) {
      return { ok: true, nodes: 0, edges: 0, ids: [...p.ids], skipped, newNodes: [], newEdges: [] };
    }
    setAddedNodes((a) => [...a, ...nodes]);
    setAddedEdges((e) => [...e, ...edges]);
    const newIds = nodes.map((x) => x.id);
    const allIds = [...new Set([...p.ids, ...newIds])].slice(0, cap);
    p.commit(allIds);
    p.setSel(new Set(newIds));
    p.setMsg(`Added ${nodes.length} nodes and ${edges.length} relationships as drafts — sync to save`);
    return { ok: true, nodes: nodes.length, edges: edges.length, ids: allIds, skipped, newNodes: nodes, newEdges: edges };
  };

  /** Turn a scene file's snapshot into draft nodes/edges so Sync writes it
   *  into the project database (and Schema/Legend can see the new types). */
  const importSceneAsDrafts = (scene: Scene, mode: "replace" | "merge" = "replace"): {
    ok: boolean; error?: string; nodes: number; edges: number; ids: string[];
    pos: Record<string, [number, number]>; map: Map<string, string>;
  } => {
    const snap = scene.snapshot;
    if (!snap?.nodes?.length) return { ok: false, error: "Scene has no embedded node data", nodes: 0, edges: 0, ids: [], pos: {}, map: new Map() };
    const keyOf = (cat: string, props: Record<string, any>) => {
      const label = String(props.name ?? props.title ?? "").trim().toLowerCase();
      return label ? `${cat}\u0000${label}` : "";
    };
    // Reuse existing scene/draft nodes by id or by category+caption. Merge
    // must not clone nodes that are already on the canvas (or in the DB).
    const existingByKey = new Map<string, string>();
    for (const n of [...p.nodes, ...addedNodes]) {
      const k = keyOf(n.cat, n.props);
      if (k) existingByKey.set(k, n.id);
    }
    const map = new Map<string, string>();
    const nodes: GNode[] = [];
    const pos: Record<string, [number, number]> = {};
    let n = nodeCounter.current;
    for (const sn of snap.nodes) {
      const type = String(sn.cat || "Node").trim();
      if (!validSchemaName(type)) continue;
      const props = { ...(sn.props ?? {}) };
      if (typeof props.name !== "string" || !props.name) {
        props.name = typeof props.title === "string" && props.title ? props.title : `${type} ${n}`;
      }
      const k = keyOf(type, props);
      const reuse = (p.ids.includes(sn.id) || addedNodes.some((x) => x.id === sn.id) ? sn.id : undefined)
        ?? (k ? existingByKey.get(k) : undefined);
      if (reuse) { map.set(sn.id, reuse); continue; }
      const id = store.makeTempId(`bloom${Date.now().toString(36)}${n++}`);
      const pt = scene.pos?.[sn.id];
      const node: GNode = { id, cat: type, labels: sn.labels, props, ...(pt ? { x: pt[0], y: pt[1] } : {}) };
      p.pos.current?.set(id, node);
      if (pt) pos[id] = [pt[0], pt[1]];
      if (k) existingByKey.set(k, id);
      map.set(sn.id, id);
      nodes.push(node);
    }
    if (!map.size) return { ok: false, error: "No importable nodes in the scene", nodes: 0, edges: 0, ids: [], pos: {}, map };
    const newSet = new Set(nodes.map((x) => x.id));
    const hasEdge = (source: string, target: string, pred: string) =>
      p.links.some((l) => l.source === source && l.target === target && l.pred === pred) ||
      addedEdges.some((e) => e.source === source && e.target === target && e.pred === pred);
    const edges: GLink[] = [];
    for (const se of snap.edges ?? []) {
      const source = map.get(se.source), target = map.get(se.target);
      if (!source || !target) continue;
      if (hasEdge(source, target, se.pred)) continue;
      // Both endpoints already exist: the relationship is already in the
      // database even if it is not on the current canvas. Do not duplicate it.
      if (!newSet.has(source) && !newSet.has(target)) continue;
      edges.push({ source, target, pred: se.pred, ...(se.facets ? { facets: { ...se.facets } } : {}) });
    }
    nodeCounter.current = n;
    const newIds = nodes.map((x) => x.id);
    const mappedIds = [...new Set(map.values())];
    if (mode === "replace") {
      setAddedNodes(nodes);
      setAddedEdges(edges);
      p.commit(mappedIds);
    } else {
      setAddedNodes((a) => [...a, ...nodes]);
      setAddedEdges((e) => [...e, ...edges]);
      p.commit([...p.ids, ...newIds]);
    }
    p.setSel(new Set(newIds.length ? newIds : mappedIds));
    p.setMsg(nodes.length
      ? `Imported ${nodes.length} new nodes and ${edges.length} relationships as drafts — sync to save`
      : "Scene already matches the canvas — nothing new to sync");
    const ids = mode === "merge" ? [...p.ids, ...newIds] : mappedIds;
    return { ok: true, nodes: nodes.length, edges: edges.length, ids, pos, map };
  };

  const remapIds = (map: Map<string, string>) => {
    const R = (id: string) => map.get(id) ?? id;
    const np = new Map<string, GNode>();
    p.pos.current?.forEach((n, id) => { n.id = R(id); np.set(R(id), n); });
    if (p.pos.current) { p.pos.current.clear(); np.forEach((n, id) => p.pos.current!.set(id, n)); }
    p.setNodes((ns) => [...ns]);
    p.setLinks((ls) => ls.map((l) => ({ ...l, source: R(l.source), target: R(l.target) })));
    p.setSel((s) => new Set([...s].map(R)));
    p.setSelected((s) => (s ? { ...s, id: R(s.id) } : s));
    p.setGroups((gs) => gs.map((g) => ({ ...g, nodeIds: g.nodeIds.map(R) })));
    p.setEnds((e) => ({ from: e.from && R(e.from), to: e.to && R(e.to) }));
    p.setInsp(null);
    p.clearAlgo();
    // remap history ids; entry drafts stay as-is (sync clears history right after)
    p.setPast((x) => x.map((e) => ({ ...e, ids: e.ids.map(R) })));
    p.setFuture((f) => f.map((e) => ({ ...e, ids: e.ids.map(R) })));
    const scenes = p.sceneList.map((s) => ({ ...s, ids: s.ids.map(R), pos: Object.fromEntries(Object.entries(s.pos).map(([k, v]) => [R(k), v])) }));
    p.setSceneList(scenes);
    p.saveScenes(scenes);
    p.setIds((cur) => cur.map(R));
  };

  const doSync = async (pending?: PendingSync): Promise<{ ok: boolean; nodes?: number; edges?: number; edits?: number; remap?: Record<string, string>; error?: string; note?: string }> => {
    if (!p.v) return { ok: false, error: "Schema not loaded" };
    if (syncing.current) return { ok: false, error: "A sync is already running" };
    // Drafts are unsynced work for THIS project: sync them even when they are
    // not scene members (e.g. the project was reopened from saved draft state).
    const draftNodes = [...new Map([...addedNodes, ...(pending?.nodes ?? [])].map((n) => [n.id, n])).values()];
    const draftEdges = [...new Map([...addedEdges, ...(pending?.edges ?? [])]
      .map((e) => [edgeKeyOf(e.source, e.target, e.pred), e])).values()];
    const ids = new Set([...p.ids, ...(pending?.ids ?? []), ...draftNodes.map((n) => n.id)]);
    const ln = draftNodes.filter((n) => ids.has(n.id));
    const le = draftEdges.filter((e) => ids.has(e.source) && ids.has(e.target));
    const ne = Object.fromEntries(Object.entries(nodeEdits).filter(([id]) => p.ids.includes(id)));
    const addedKeys = new Set(le.map((e) => edgeKeyOf(e.source, e.target, e.pred)));
    const newFacets: Record<string, Record<string, any>> = {};
    // bulk_create/create_edge carry facets on the staged edge itself; store.sync
    // reads them from edgeFacets, so copy them across (BUG_REPORT #7).
    for (const e of le) {
      if (e.facets && Object.keys(e.facets).length) newFacets[edgeKeyOf(e.source, e.target, e.pred)] = e.facets;
    }
    const oldEdits: Record<string, EdgeEdit> = {};
    for (const [k, ed] of Object.entries(edgeEdits)) {
      if (!ids.has(ed.source) || !ids.has(ed.target)) continue;
      if (addedKeys.has(k)) newFacets[k] = ed.facets;
      else oldEdits[k] = ed;
    }
    if (!ln.length && !le.length && !Object.keys(ne).length && !Object.keys(oldEdits).length) {
      p.setMsg("Nothing to sync");
      flushAfterSync();
      return { ok: true, nodes: 0, edges: 0, edits: 0, note: "Nothing to sync" };
    }
    syncing.current = true;
    p.setMsg("Syncing…");
    try {
      const r = await store.sync({ nodes: ln, edges: le, edgeFacets: newFacets, nodeEdits: ne, edgeEdits: oldEdits });
      remapIds(new Map(Object.entries(r.remap)));
      setAddedNodes([]);
      setAddedEdges([]);
      setNodeEdits({});
      setEdgeEdits({});
      setPropTypes({});
      store.loadSchema().then(p.setV).catch(() => {});
      p.setMsg(`Synced ${r.nodes} node${r.nodes === 1 ? "" : "s"}, ${r.edges} edge${r.edges === 1 ? "" : "s"}${r.edits ? `, ${r.edits} edit${r.edits === 1 ? "" : "s"}` : ""}`);
      // temp ids are real now: pre-sync history would resurrect stale drafts
      p.setPast([]);
      p.setFuture([]);
      flushAfterSync();
      return { ok: true, nodes: r.nodes, edges: r.edges, edits: r.edits, remap: r.remap };
    } catch (err) {
      const error = err instanceof Error ? err.message : "Sync failed";
      p.setMsg(err instanceof Error ? `Sync failed: ${err.message}` : "Sync failed");
      return { ok: false, error };
    } finally {
      syncing.current = false;
    }
  };

  /**
   * Agent-driven sync. Schema changes are explicit: without `applySchema`
   * the call stops at a reviewable draft instead of silently altering DDL.
   */
  const syncForAgent = async (applySchema = false, pending?: PendingSync) => {
    if (!p.v) return { ok: false, error: "Schema not loaded" };
    const draftNodes = [...new Map([...addedNodes, ...(pending?.nodes ?? [])].map((n) => [n.id, n])).values()];
    const draftEdges = [...new Map([...addedEdges, ...(pending?.edges ?? [])]
      .map((e) => [edgeKeyOf(e.source, e.target, e.pred), e])).values()];
    const ids = new Set([...p.ids, ...(pending?.ids ?? []), ...draftNodes.map((n) => n.id)]);
    const draft = buildSchemaDraft(p.v, store.schemaCaps, {
      nodes: p.nodes,
      newNodes: draftNodes.filter((n) => ids.has(n.id)),
      newEdges: draftEdges.filter((e) => ids.has(e.source) && ids.has(e.target)),
      nodeEdits: Object.fromEntries(Object.entries(nodeEdits).filter(([id]) => p.ids.includes(id))),
      propTypes: drafts.propTypes,
    });
    const hasSchemaChanges = !!draft && (draft.types.some((t) => t.on && t.preds.length) || draft.preds.some((x) => x.on));
    if (draft && hasSchemaChanges) {
      if (!applySchema) return { ok: false, error: "schema_review_required", schema: draft };
      p.setMsg("Updating schema...");
      try {
        await store.applySchemaDraft(draft);
        p.setV(await store.loadSchema());
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    }
    return doSync(pending);
  };
  /** run sync(), then fn on success (a schema review in between is fine; a
   * failed or abandoned sync never runs it) */
  const syncThen = (fn: () => void) => {
    afterSync.current.push(fn);
    sync();
  };
  const cancelAfterSync = () => {
    afterSync.current = [];
  };
  const applySchemaReview = async (d: SchemaDraft) => {
    if (!p.v) return;
    const empty = !d.types.some((t) => t.on && t.preds.length) && !d.preds.some((x) => x.on);
    if (empty) {
      setSchemaReview(null);
      void doSync();
      return;
    }
    p.setMsg("Updating schema…");
    try {
      await store.applySchemaDraft(d);
      setSchemaReview(null);
      await doSync();
    } catch (err) {
      p.setMsg(err instanceof Error ? `Schema update failed: ${err.message}` : "Schema update failed");
    }
  };
  const sync = () => {
    if (syncing.current) return;
    const draft = p.v ? buildSchemaDraft(p.v, store.schemaCaps, {
      nodes: p.nodes,
      newNodes: addedNodes.filter((n) => p.ids.includes(n.id)),
      newEdges: addedEdges.filter((e) => p.ids.includes(e.source) && p.ids.includes(e.target)),
      nodeEdits: Object.fromEntries(Object.entries(nodeEdits).filter(([id]) => p.ids.includes(id))),
      propTypes: drafts.propTypes,
    }) : null;
    if (draft) setSchemaReview(draft);
    else void doSync();
  };

  const setNodeProp = (id: string, key: string, val: unknown, type?: string) => {
    p.commit(p.ids);
    if (type) setPropTypes((m) => (m[key] === type ? m : { ...m, [key]: type }));
    if (store.isTempId(id)) {
      setAddedNodes((a) => a.map((n) => {
        if (n.id !== id) return n;
        const next = { ...n, props: { ...n.props, [key]: val } };
        p.pos.current?.set(id, next);
        return next;
      }));
    } else {
      setNodeEdits((e) => {
        const cur = e[id] ?? { set: {}, del: [] as string[] };
        return { ...e, [id]: { set: { ...cur.set, [key]: val }, del: cur.del.filter((k) => k !== key) } };
      });
    }
  };
  const delNodeProp = (id: string, key: string) => {
    p.commit(p.ids);
    setPropTypes((m) => {
      if (!(key in m)) return m;
      const { [key]: _, ...rest } = m;
      return rest;
    });
    if (store.isTempId(id)) {
      setAddedNodes((a) => a.map((n) => {
        if (n.id !== id) return n;
        const props = { ...n.props };
        delete props[key];
        const next = { ...n, props };
        p.pos.current?.set(id, next);
        return next;
      }));
    } else {
      const orig = p.nodes.find((n) => n.id === id)?.props ?? {};
      setNodeEdits((e) => {
        const cur = e[id] ?? { set: {}, del: [] as string[] };
        const set = { ...cur.set };
        delete set[key];
        const del = cur.del.filter((k) => k !== key);
        if (key in orig) del.push(key);
        return { ...e, [id]: { set, del } };
      });
    }
  };
  const curEdgeFacets = (): Record<string, any> | null => {
    if (!p.edgeSel) return null;
    const k = edgeKeyOf(p.edgeSel.source, p.edgeSel.target, p.edgeSel.pred);
    if (edgeEdits[k]) return edgeEdits[k].facets;
    return p.links.find((x) => x.source === p.edgeSel!.source && x.target === p.edgeSel!.target && x.pred === p.edgeSel!.pred)?.facets ?? {};
  };
  const setEdgeFacet = (key: string, val: unknown, type?: string) => {
    if (!p.edgeSel) return;
    p.commit(p.ids);
    if (type) setPropTypes((m) => (m[key] === type ? m : { ...m, [key]: type }));
    const k = edgeKeyOf(p.edgeSel.source, p.edgeSel.target, p.edgeSel.pred);
    const base = edgeEdits[k]?.facets ?? curEdgeFacets() ?? {};
    setEdgeEdits((e) => ({ ...e, [k]: { source: p.edgeSel!.source, target: p.edgeSel!.target, pred: p.edgeSel!.pred, facets: { ...base, [key]: val } } }));
  };
  const delEdgeFacet = (key: string) => {
    if (!p.edgeSel) return;
    p.commit(p.ids);
    setPropTypes((m) => {
      if (!(key in m)) return m;
      const { [key]: _, ...rest } = m;
      return rest;
    });
    const k = edgeKeyOf(p.edgeSel.source, p.edgeSel.target, p.edgeSel.pred);
    const base = edgeEdits[k]?.facets ?? curEdgeFacets() ?? {};
    const facets = { ...base };
    delete facets[key];
    setEdgeEdits((e) => ({ ...e, [k]: { source: p.edgeSel!.source, target: p.edgeSel!.target, pred: p.edgeSel!.pred, facets } }));
  };
  /**
   * Facet edit by endpoint, independent of the inspector selection: add/update
   * keys with `set` and remove keys with `del` in one staged change.
   */
  const updateEdgeFacets = (
    source: string, target: string, pred: string,
    set: Record<string, unknown> = {}, del: string[] = [],
  ): { ok: boolean; error?: string; facets?: Record<string, unknown> } => {
    if (!p.v) return { ok: false, error: "Schema not loaded" };
    if (!p.ids.includes(source) || !p.ids.includes(target)) return { ok: false, error: "Both nodes must be on the canvas" };
    const k = edgeKeyOf(source, target, pred);
    const base = edgeEdits[k]?.facets
      ?? p.links.find((x) => x.source === source && x.target === target && x.pred === pred)?.facets
      ?? {};
    const facets: Record<string, unknown> = { ...base, ...set };
    for (const key of del) delete facets[key];
    p.commit(p.ids);
    setEdgeEdits((e) => ({ ...e, [k]: { source, target, pred, facets } }));
    return { ok: true, facets };
  };
  /** clear draft state without asking (callers show their own confirm first) */
  const discardDraftNow = () => {
    const drop = new Set([...addedNodes.map((n) => n.id)]);
    setAddedNodes([]);
    setAddedEdges([]);
    setNodeEdits({});
    setEdgeEdits({});
    setPropTypes({});
    p.commit(p.ids.filter((id) => !drop.has(id)));
    p.setSel(new Set());
    p.setMsg("Draft discarded");
  };
  const discardDraft = () => {
    if (!addedNodes.length && !addedEdges.length && !Object.keys(nodeEdits).length && !Object.keys(edgeEdits).length) return;
    p.askConfirm({
      title: "Discard unsynced changes?",
      message: "Added nodes, drawn relationships and property edits that were never synced will be lost.",
      confirmLabel: "Discard",
      danger: true,
      onConfirm: () => discardDraftNow(),
    });
  };

  const dirtyCount =
    addedNodes.filter((n) => p.ids.includes(n.id)).length +
    addedEdges.filter((e) => p.ids.includes(e.source) && p.ids.includes(e.target)).length +
    Object.keys(nodeEdits).filter((id) => p.ids.includes(id)).length +
    Object.keys(edgeEdits).filter((k) => {
      const e = edgeEdits[k];
      return p.ids.includes(e.source) && p.ids.includes(e.target);
    }).length;

  return {
    newRel, setNewRel, pendingCreate, setPendingCreate, schemaReview, setSchemaReview,
    clickPos, addNode, saveCreated, createDraftNode, bulkCreate, connectNodes, importSceneAsDrafts, remapIds,
    sync, doSync, syncForAgent, applySchemaReview, syncThen, cancelAfterSync,
    setNodeProp, delNodeProp, curEdgeFacets, setEdgeFacet, delEdgeFacet, updateEdgeFacets, discardDraft, discardDraftNow, dirtyCount,
  };
}

export type DraftsApi = ReturnType<typeof useDrafts>;
