/**
 * GraphStore over Relate (embedded Cypher). Talks to a CypherRunner picked
 * from the target string: :memory: (WASM), opfs:name (durable WASM worker)
 * or a `relate serve` HTTP endpoint.
 */
import {
  EDGE, PROJECT_CHANGED_EVENT, STORE_RELOAD_EVENT, edgeKeyOf, inferValueType,
  type DbManager, type GLink, type GNode, type GraphStore, type Inspection,
  type Pattern, type SchemaCaps, type SchemaDraft, type SchemaProp,
  type SchemaView, type SearchCaps, type SyncDraft, type SyncResult,
} from "@graph-craft/core";
import * as Q from "./cypher";
import { getSessionInfo } from "../system/current";
import { createRelateImporter } from "./relate-import";
import { HttpRunner } from "./drivers/http";
import { OpfsRunner } from "./drivers/opfs";
import { SidecarRunner, cloneStore, resolveStoreDir, runSidecar } from "./drivers/sidecar";
import { isDesktop, parseFileTarget } from "./drivers/sidecar-cmd";
import { WasmRunner } from "./drivers/wasm";
import type { CypherRunner } from "./drivers/types";

export const TARGET_KEY = "relate-target";
const DEFAULT_TARGET = "opfs:graph";
/** Craft storage prefix (must match main.tsx) + per-target noseed markers. */
export const STORAGE_PREFIX = "gcr";
const NOSEED_PREFIX = "noseed:";
export const noseedKey = (target: string): string => `${NOSEED_PREFIX}${target}`;

function openRunner(target: string): CypherRunner {
  const t = target.trim() || DEFAULT_TARGET;
  if (t === ":memory:") return new WasmRunner();
  const opfs = t.match(/^opfs:([A-Za-z0-9_-]{1,64})$/);
  if (opfs) return new OpfsRunner(opfs[1]);
  const file = isDesktop() ? parseFileTarget(t) : null;
  if (file) return new SidecarRunner(file);
  return new HttpRunner(t);
}

const str = (v: unknown): string => String(v ?? "");
const asRecord = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : []);

/** Cypher rejects map-valued properties: store complex values as JSON text. */
function sanitizeValue(v: unknown): unknown {
  if (v === null || v === undefined || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v) && v.every((x) => x === null || ["string", "number", "boolean"].includes(typeof x))) return v;
  return JSON.stringify(v);
}
const sanitizeProps = (props: Record<string, any>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(props).map(([k, v]) => [k, sanitizeValue(v)]));

const caps: SearchCaps = {
  // Cypher text matching works without indexes (it scans), so every scalar is searchable.
  searchable: (p) => p.type !== EDGE,
  typeHint: (t) => ({ string: "text", int: "number", float: "number", bool: "true / false", datetime: "date", geo: "geo", [EDGE]: "relation" }[t] ?? t),
  valueRank: (p) => (p.indexes.length ? 0 : p.type === "string" ? 2 : 3),
};

export class RelateStore implements GraphStore {
  readonly id = "relate";
  readonly displayName = "Relate";
  readonly caps = caps;
  readonly help = { dbName: "Relate", idSample: "0,1" };
  readonly targetHint = "Where the graph lives: :memory: (in-browser, this tab), opfs:name (in-browser, durable per project), or a relate serve URL such as http://localhost:7474 (proxied as /relate)."
    + (isDesktop() ? " On desktop, an absolute folder path or file:// URL opens a real-file project via the bundled sidecar." : "");
  readonly syncLabel = "Save to Relate";
  private runner: CypherRunner;
  private schema: SchemaView | null = null;
  /** property -> labels carrying it (for label-scoped index DDL) */
  private propLabels = new Map<string, string[]>();
  /** label -> node count; used to prefer a specific label over a common one */
  private labelCounts = new Map<string, number>();

  readonly schemaCaps: SchemaCaps = {
    scalarTypes: ["string", "int", "float", "bool", "datetime", "geo"],
    hiddenTypes: [],
    indexTokens: (t) => (t === EDGE ? [] : ["indexed"]),
    // New scalar properties arrive indexed (untick in review to skip); edges take no index.
    defaultIndexes: (t) => (t === EDGE ? [] : ["indexed"]),
    reversible: () => false,
    reverseLabel: "Reverse edges",
    edgeType: EDGE,
    typeNoun: "Label",
    propNoun: "Property",
    intro: "Cypher traverses both directions natively, and every property is searchable (unindexed search scans). Add an index where scans feel slow.",
    previewChange: (prop, indexes) => {
      if (prop.type === EDGE || !indexes.length) return null;
      const labels = this.propLabels.get(prop.name) ?? [];
      if (!labels.length) return null;
      return Q.createIndex(labels[0], prop.name).statement;
    },
    status: (prop, indexes) => {
      if (prop.type === EDGE) return { label: "", ok: true };
      return indexes.length ? { label: "indexed", ok: true } : { label: "searchable (scan)", ok: true };
    },
    warnings: (schema) => {
      const bare = schema.props.filter((x) => x.type !== EDGE && !x.indexes.length).length;
      return bare ? [`${bare} ${bare === 1 ? "property has" : "properties have"} no index (search scans).`] : [];
    },
  };

  constructor(target = localStorage.getItem(TARGET_KEY) || DEFAULT_TARGET) {
    this.runner = openRunner(target);
  }

  getTarget = () => localStorage.getItem(TARGET_KEY) || DEFAULT_TARGET;
  setTarget = async (t: string) => {
    localStorage.setItem(TARGET_KEY, t.trim() || DEFAULT_TARGET);
    // Wait for the old sidecar to exit before opening the next store: an
    // orphaned child keeps file handles and can recreate a deleted store.
    await this.runner.close?.();
    this.runner = openRunner(this.getTarget());
    this.schema = null;
    // The Explorer may still be mounted (same project reopened): tell it to
    // retry schema load/hydration against the fresh runner.
    if (typeof window !== "undefined") window.dispatchEvent(new Event(STORE_RELOAD_EVENT));
  };
  isTempId = (id: string) => id.startsWith("tmp:");
  makeTempId = (tag: string) => `tmp:${tag}`;

  connectionStatus = (): string[] => {
    if (this.runner instanceof SidecarRunner) {
      const i = this.runner.info();
      if (!i) return [`Sidecar: ${this.runner.storePath} (starting…)`];
      return [
        `Sidecar: ${i.storePath} (pid ${i.pid})`,
        `Database MCP: ${i.mcpUrl}`,
      ];
    }
    return [this.runner.label];
  };

  dbMcpInfo = () => {
    if (!(this.runner instanceof SidecarRunner)) return null;
    const i = this.runner.info();
    if (!i) return null;
    return { url: i.mcpUrl, user: i.auth.user, pass: i.auth.pass, expiresAt: getSessionInfo()?.agentExpiresAt };
  };

  /** Logout: stop the sidecar so its DB-MCP credential dies with the session.
   * The runner restarts lazily on the next query after a new login. */
  closeAgentAccess = async (): Promise<void> => {
    await this.runner.close?.();
  };

  database = (): DbManager | null => {
    // WASM runners have no files to manage; the Data view stays hidden.
    if (!isDesktop() || !(this.runner instanceof SidecarRunner)) return null;
    const sidecar = this.runner;
    /** Project dir (bundles keep backups beside the `.rl` file). */
    const baseDir = async (): Promise<string> => {
      const t = sidecar.storePath;
      if (!t.toLowerCase().endsWith(".rl")) return t;
      const { dirname } = await import("@tauri-apps/api/path");
      return dirname(t);
    };
    const notify = () => window.dispatchEvent(
      new CustomEvent(PROJECT_CHANGED_EVENT, { detail: { id: this.getTarget() } }),
    );
    return {
      kind: "embedded",
      info: async () => {
        await this.q("RETURN 1 AS n");
        const store = sidecar.info()?.storePath ?? sidecar.storePath;
        const r = await runSidecar(["info", "--database", store, "--json"]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || "info failed");
        const j = JSON.parse(r.stdout) as {
          node_count?: unknown; rel_count?: unknown; total_bytes?: unknown; layout?: unknown;
        };
        return {
          nodes: typeof j.node_count === "number" ? j.node_count : undefined,
          rels: typeof j.rel_count === "number" ? j.rel_count : undefined,
          bytes: typeof j.total_bytes === "number" ? j.total_bytes : undefined,
          layout: typeof j.layout === "string" ? j.layout : undefined,
          storePath: store,
        };
      },
      listBackups: async () => {
        const { readDir } = await import("@tauri-apps/plugin-fs");
        const { join } = await import("@tauri-apps/api/path");
        const dir = await join(await baseDir(), "backups");
        const rows = await readDir(dir).catch(() => []);
        return rows
          .filter((e) => e.isFile && e.name.toLowerCase().endsWith(".rl"))
          .map((e) => ({ name: e.name, path: `${dir}/${e.name}` }))
          .sort((a, b) => (a.name < b.name ? 1 : -1));
      },
      backup: async () => {
        await this.q("RETURN 1 AS n");
        const store = sidecar.info()?.storePath ?? sidecar.storePath;
        const { mkdir } = await import("@tauri-apps/plugin-fs");
        const { join } = await import("@tauri-apps/api/path");
        const dir = await join(await baseDir(), "backups");
        await mkdir(dir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        const dst = await join(dir, `backup-${stamp}.rl`);
        await cloneStore(store, dst);
        return dst;
      },
      restore: async (backupPath: string) => {
        const t = sidecar.storePath;
        const store = t.toLowerCase().endsWith(".rl") ? t : await resolveStoreDir(t);
        sidecar.close();
        await cloneStore(backupPath, store);
        this.runner = openRunner(this.getTarget());
        this.schema = null;
        notify();
      },
      wipe: async () => {
        await this.q("MATCH (n) DETACH DELETE n");
        this.schema = null;
        notify();
      },
    };
  };

  /** Live counts from the open store. `relate info` opens a second process
   *  against the on-disk checkpoint, so it can lag behind a running server's
   *  writes (BUG_REPORT #4). */
  liveCounts = async (): Promise<{ nodes: number; rels: number } | null> => {
    try {
      const [n, r] = await Promise.all([
        this.q<{ c: unknown }>(Q.countAll().statement),
        this.q<{ c: unknown }>("MATCH ()-[r]->() RETURN count(r) AS c"),
      ]);
      return { nodes: Number(n[0]?.c) || 0, rels: Number(r[0]?.c) || 0 };
    } catch {
      return null;
    }
  };

  private async q<T = Record<string, unknown>>(statement: string, params?: Record<string, unknown>): Promise<T[]> {
    const r = await this.runner.run(statement, params);
    return r.rows as T[];
  }

  async loadSchema(): Promise<SchemaView> {
    const [labelRows, relRows, edgeRows, countRows] = await Promise.all([
      this.q<{ label: unknown }>(Q.Q_LABELS),
      this.q<{ t: unknown }>(Q.Q_RELTYPES),
      this.q<{ src: unknown; pred: unknown; dst: unknown }>(Q.Q_EDGES),
      this.q<{ label: unknown; n: unknown }>(Q.Q_LABEL_COUNTS).catch(() => []),
    ]);
    this.labelCounts = new Map(countRows.map((r) => [str(r.label), Number(r.n) || 0]));
    const types = [...new Set(labelRows.map((r) => str(r.label)))].sort();
    const relTypes = [...new Set(relRows.map((r) => str(r.t)))].sort();
    const propSamples = new Map<string, { labels: string[]; values: unknown[] }>();
    const fields: Record<string, string[]> = {};
    await Promise.all(types.map(async (label) => {
      const rows = await this.q<{ props: unknown }>(Q.propsSample(label));
      const keys = new Set<string>();
      for (const row of rows) {
        for (const [k, val] of Object.entries(asRecord(row.props))) {
          keys.add(k);
          const e = propSamples.get(k) ?? { labels: [], values: [] };
          if (!e.labels.includes(label)) e.labels.push(label);
          if (e.values.length < 5) e.values.push(val);
          propSamples.set(k, e);
        }
      }
      fields[label] = [...keys].sort();
    }));
    // Index inventory: tolerated when the engine lacks SHOW INDEXES.
    const indexed = new Set<string>();
    try {
      const rows = await this.q<Record<string, unknown>>(Q.Q_INDEXES);
      for (const row of rows) {
        const labels = asList(row.labelsOrTypes ?? row.labels).filter(Boolean);
        for (const p of asList(row.properties ?? row.property)) {
          void labels;
          indexed.add(str(p));
        }
      }
    } catch {
      /* v1: index kinds unverified; search works without them */
    }
    this.propLabels = new Map([...propSamples.entries()].map(([k, e]) => [k, e.labels]));
    const props: SchemaProp[] = [
      ...[...propSamples.entries()].map(([name, e]) => ({
        name,
        type: inferValueType(e.values),
        indexes: indexed.has(name) ? ["indexed"] : [],
        reverse: false,
        index: indexed.has(name),
        list: e.values.some((v) => Array.isArray(v)),
      })),
      ...relTypes.map((name) => ({ name, type: EDGE, indexes: [] as string[], reverse: true, index: false })),
    ];
    this.schema = {
      types,
      props,
      edges: edgeRows.map((r) => ({ src: str(r.src), pred: str(r.pred), dst: str(r.dst) })),
      fields,
    };
    return this.schema;
  }

  private requireSchema(): SchemaView {
    if (!this.schema) throw new Error("Connect first: schema not loaded");
    return this.schema;
  }

  /**
   * Multi-label display category. The common/shared label (for example a
   * broad "Reference Entity") must not win color/legend just because it is
   * `labels[0]`; prefer the least frequent label, tie-break alphabetically.
   * All labels are still kept on the node for the inspector/MCP.
   */
  private async ensureLabelCounts(): Promise<void> {
    if (this.labelCounts.size) return;
    const rows = await this.q<{ label: unknown; n: unknown }>(Q.Q_LABEL_COUNTS).catch(() => []);
    this.labelCounts = new Map(rows.map((r) => [str(r.label), Number(r.n) || 0]));
  }

  private displayLabel(labels: string[]): string {
    if (!labels.length) return "Node";
    if (!this.labelCounts.size) return labels[0];
    let best = labels[0];
    let bestCount = this.labelCounts.get(best) ?? Number.MAX_SAFE_INTEGER;
    for (const label of labels.slice(1)) {
      const count = this.labelCounts.get(label) ?? Number.MAX_SAFE_INTEGER;
      if (count < bestCount || (count === bestCount && label.localeCompare(best) < 0)) {
        best = label;
        bestCount = count;
      }
    }
    return best;
  }

  async hydrate(ids: string[]): Promise<{ nodes: GNode[]; links: GLink[] }> {
    if (!ids.length) return { nodes: [], links: [] };
    const [ns, es] = await Promise.all([
      this.q<{ id: unknown; labels: unknown; props: unknown }>(Q.hydrateNodes(ids).statement, { ids }),
      this.q<{ s: unknown; t: unknown; pred: unknown; facets: unknown }>(Q.hydrateEdges(ids).statement, { ids }),
    ]);
    await this.ensureLabelCounts();
    const nodes = ns.map((r) => {
      const labels = asList(r.labels);
      return { id: str(r.id), cat: this.displayLabel(labels), labels, props: asRecord(r.props) };
    });
    const links = es.map((r) => {
      const facets = asRecord(r.facets);
      const base = { source: str(r.s), target: str(r.t), pred: str(r.pred) };
      return Object.keys(facets).length ? { ...base, facets } : base;
    });
    return { nodes, links };
  }

  async neighbors(id: string, limit = 15, only?: { pred: string; back: boolean }): Promise<string[]> {
    const relCount = this.schema?.props.filter((p) => p.type === EDGE).length ?? 1;
    const lim = only ? limit : Math.min(10000, limit * Math.max(1, relCount));
    const { statement, params } = Q.neighbors(id, lim, only);
    const rows = await this.q<{ id: unknown }>(statement, params);
    return [...new Set(rows.map((r) => str(r.id)).filter((x) => x && x !== id))];
  }

  async shortest(a: string, b: string): Promise<string[]> {
    const { statement, params } = Q.shortest(a, b);
    const rows = await this.q<{ ids: unknown }>(statement, params);
    return asList(rows[0]?.ids);
  }

  async inspect(id: string): Promise<Inspection | null> {
    const schema = this.requireSchema();
    const nodeRows = await this.q<{ id: unknown; labels: unknown; props: unknown }>(Q.inspectNode(id).statement, { id });
    const head = nodeRows[0];
    if (!head) return null;
    const labels = asList(head.labels);
    const toNode = (r: { id: unknown; labels: unknown; props: unknown }): GNode => {
      const ls = asList(r.labels);
      return { id: str(r.id), cat: this.displayLabel(ls), labels: ls, props: asRecord(r.props) };
    };
    const rels = schema.props.filter((p) => p.type === EDGE).map((p) => p.name);
    const groups: Inspection["groups"] = [];
    await Promise.all(rels.flatMap((pred) => ([false, true] as const).map(async (back) => {
      const { statement, params } = Q.inspectGroup(id, pred, back);
      const rows = await this.q<{ id: unknown; labels: unknown; props: unknown }>(statement, params);
      if (rows.length) groups.push({ pred, back, label: back ? `← ${pred}` : `${pred} →`, nodes: rows.map(toNode) });
    })));
    groups.sort((a, b) => a.label.localeCompare(b.label));
    return { node: toNode(head), groups };
  }

  async suggestValues(type: string | undefined, prop: SchemaProp, text: string): Promise<string[]> {
    const built = Q.suggest(type, prop.name, prop.type, text);
    if (!built) return [];
    try {
      const rows = await this.q<{ v: unknown }>(built.statement, built.params);
      return [...new Set(rows.map((r) => String(r.v)))].slice(0, 8);
    } catch {
      return [];
    }
  }

  async sample(n = 40): Promise<string[]> {
    const { statement, params } = Q.sample(n);
    const rows = await this.q<{ id: unknown }>(statement, params);
    return rows.map((r) => str(r.id)).filter(Boolean);
  }

  async search(patterns: Pattern[], limit: number): Promise<string[]> {
    const schema = this.requireSchema();
    const allProps = schema.props.filter((p) => p.type !== EDGE).map((p) => p.name);
    const searchProps = (type: string | undefined) => {
      const names = type ? schema.fields[type] ?? allProps : allProps;
      return names.filter((n) => !schema.props.find((p) => p.name === n && p.type === EDGE));
    };
    const rs = await Promise.allSettled(patterns.map(async (p) => {
      const { statement, params } = Q.compilePattern(p, searchProps, limit);
      return this.q<Record<string, unknown>>(statement, params);
    }));
    const found = new Set<string>();
    rs.forEach((r) => {
      if (r.status !== "fulfilled") return;
      for (const row of r.value) for (const v of Object.values(row)) if (v) found.add(String(v));
    });
    if (!found.size) {
      const bad = rs.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
      throw new Error(bad ? String(bad.reason?.message ?? bad.reason) : "No matches");
    }
    return [...found];
  }

  async sync(draft: SyncDraft): Promise<SyncResult> {
    const remap: Record<string, string> = {};
    const byLabel = new Map<string, { temp: string; props: Record<string, unknown> }[]>();
    for (const n of draft.nodes) {
      if (!byLabel.has(n.cat)) byLabel.set(n.cat, []);
      byLabel.get(n.cat)!.push({ temp: n.id, props: sanitizeProps(n.props) });
    }
    for (const [label, rows] of byLabel) {
      const { statement, params } = Q.createNodes(label, rows);
      const out = await this.q<{ temp: unknown; id: unknown }>(statement, params);
      for (const r of out) remap[str(r.temp)] = str(r.id);
    }
    const R = (id: string) => remap[id] ?? id;
    const byPred = new Map<string, { s: string; t: string; facets: Record<string, unknown> }[]>();
    for (const e of draft.edges) {
      const facets = sanitizeProps(draft.edgeFacets[edgeKeyOf(e.source, e.target, e.pred)] ?? {});
      if (!byPred.has(e.pred)) byPred.set(e.pred, []);
      byPred.get(e.pred)!.push({ s: R(e.source), t: R(e.target), facets });
    }
    for (const [pred, rows] of byPred) {
      const bare = rows.filter((r) => !Object.keys(r.facets).length);
      const rich = rows.filter((r) => Object.keys(r.facets).length);
      for (const [batch, withFacets] of [[bare, false], [rich, true]] as const) {
        if (!batch.length) continue;
        const { statement, params } = Q.createEdges(pred, batch, withFacets);
        await this.q(statement, params);
      }
    }
    for (const [id, ed] of Object.entries(draft.nodeEdits)) {
      if (!Object.keys(ed.set).length && !ed.del.length) continue;
      const { statement, params } = Q.editNode(id, sanitizeProps(ed.set), ed.del);
      await this.q(statement, params);
    }
    for (const ed of Object.values(draft.edgeEdits)) {
      const { statement, params } = Q.editEdgeFacets(ed.source, ed.target, ed.pred, sanitizeProps(ed.facets));
      await this.q(statement, params);
    }
    return {
      remap,
      nodes: draft.nodes.length,
      edges: draft.edges.length,
      edits: Object.keys(draft.nodeEdits).length + Object.keys(draft.edgeEdits).length,
    };
  }

  async deleteNode(id: string): Promise<void> {
    const { statement, params } = Q.deleteNode(id);
    await this.q(statement, params);
  }

  async deleteEdge(source: string, target: string, pred: string): Promise<void> {
    const { statement, params } = Q.deleteEdge(source, target, pred);
    await this.q(statement, params);
  }

  async applySchema(statements: string[]): Promise<void> {
    for (const statement of statements) await this.q(statement);
  }

  async applySchemaDraft(d: SchemaDraft): Promise<void> {
    const stmts: string[] = [];
    const predByName = new Map(d.preds.filter((p) => p.on && p.type !== EDGE && p.indexes.includes("indexed")).map((p) => [p.name, p]));
    for (const t of d.types) {
      if (!t.on) continue;
      for (const name of t.preds) {
        if (predByName.has(name)) stmts.push(Q.createIndex(t.name, name).statement);
      }
    }
    const failures: string[] = [];
    for (const statement of stmts) {
      try {
        await this.q(statement);
      } catch (e) {
        failures.push(e instanceof Error ? e.message : String(e));
      }
    }
    if (failures.length) throw new Error(`Index creation failed (${failures.length}/${stmts.length}): ${failures[0]}`);
  }

  createImporter = () =>
    createRelateImporter(
      async (statement, params) => (await this.runner.run(statement, params)).rows as Record<string, unknown>[],
      { loadCsv: this.runner instanceof SidecarRunner || this.runner instanceof HttpRunner },
    );

  /** System DB, wired at boot; seedSample consults its noseed flags. */
  systemDb: { hasFlag(target: string, key: string): Promise<boolean> } | null = null;

  async seedSample(): Promise<void> {
    const target = this.getTarget();
    const skip = this.systemDb
      ? await this.systemDb.hasFlag(target, "noseed").catch(() => false)
      : !!localStorage.getItem(`${STORAGE_PREFIX}-${noseedKey(target)}`);
    if (skip) return;
    const res = await fetch(`${import.meta.env.BASE_URL}seed.cypher`);
    if (!res.ok) throw new Error("Sample graph not found");
    const script = await res.text();
    if (this.runner.runScript) await this.runner.runScript(script);
    else for (const statement of script.split(";\n")) { if (statement.trim()) await this.q(statement); }
    this.schema = null;
  }
}

export const relateStore = new RelateStore();
