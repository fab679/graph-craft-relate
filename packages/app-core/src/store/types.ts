/**
 * The database contract every craft implements. The whole UI (search, scene,
 * inspector, sync, schema panels) is coded against GraphStore, so graph-craft
 * (Dgraph) and graph-craft-relate (Relate) share every feature.
 */
import type { Pattern } from "../search/parse";
import type { Importer } from "../import/types";

/** Node / edge as the scene holds them (ids, category, raw properties). */
export type GNode = {
  id: string;
  /** Display category (style/legend): the most specific label for multi-label nodes. */
  cat: string;
  /** All backend labels, when the store exposes them (Neo4j-style multi-label). */
  labels?: string[];
  props: Record<string, any>;
  x?: number;
  y?: number;
};
export type GLink = { source: string; target: string; pred: string; facets?: Record<string, any> };
export type NodeEdit = { set: Record<string, any>; del: string[] };
export type EdgeEdit = { source: string; target: string; pred: string; facets: Record<string, any> };

/** SchemaProp.type value marking a relationship entry (both backends). */
export const EDGE = "edge";

/** One searchable property (or relationship) in the schema. */
export interface SchemaProp {
  name: string;
  /** scalar type name, or EDGE for relationships */
  type: string;
  /** index kinds present (dgraph tokenizers / relate index kinds) */
  indexes: string[];
  /** backward traversal searchable without extra work */
  reverse: boolean;
  index: boolean;
  list?: boolean;
}

export interface SchemaEdge {
  src: string;
  pred: string;
  dst: string;
}

/** The "perspective": categories, properties and sampled connections. */
export interface SchemaView {
  types: string[];
  props: SchemaProp[];
  edges: SchemaEdge[];
  fields: Record<string, string[]>;
}

export interface InspectionGroup {
  pred: string;
  back: boolean;
  label: string;
  nodes: GNode[];
}

export interface Inspection {
  node: GNode;
  groups: InspectionGroup[];
}

/** Pre-save schema review (shared dialog, per-backend wording via SchemaCaps). */
export interface SchemaTypeDraft {
  name: string;
  isNew: boolean;
  preds: string[];
  existing: number;
  on: boolean;
}

export interface SchemaPredDraft {
  name: string;
  type: string;
  indexes: string[];
  rev: boolean;
  on: boolean;
  list: boolean;
  sample: string;
}

export interface SchemaDraft {
  types: SchemaTypeDraft[];
  preds: SchemaPredDraft[];
}

/** Everything the save pill holds: new nodes/edges plus edits to synced data. */
export interface SyncDraft {
  nodes: { id: string; cat: string; props: Record<string, any> }[];
  edges: { source: string; target: string; pred: string }[];
  /** facets on not-yet-synced edges, keyed by edgeKeyOf */
  edgeFacets: Record<string, Record<string, any>>;
  nodeEdits: Record<string, NodeEdit>;
  edgeEdits: Record<string, EdgeEdit>;
}

export interface SyncResult {
  /** temp id -> real id */
  remap: Record<string, string>;
  nodes: number;
  edges: number;
  edits: number;
}

/** Per-backend search behaviour consumed by the shared search UI. */
export interface SearchCaps {
  searchable(p: SchemaProp): boolean;
  /** datatype hint shown in pickers */
  typeHint(type: string): string;
  /** value-suggestion priority (lower first) */
  valueRank(p: SchemaProp): number;
}

/** Per-backend schema behaviour consumed by the schema UI. */
export interface SchemaCaps {
  scalarTypes: string[];
  hiddenTypes: string[];
  indexTokens(type: string): string[];
  defaultIndexes(type: string): string[];
  reversible(type: string): boolean;
  reverseLabel: string;
  edgeType: string;
  typeNoun: string;
  propNoun: string;
  /** preview statement(s) for an index/reverse change, null when unrenderable */
  previewChange(prop: SchemaProp, indexes: string[], reverse: boolean): string | null;
  status(prop: SchemaProp, indexes: string[], reverse: boolean): { label: string; ok: boolean };
  warnings(schema: SchemaView): string[];
  intro: string;
}

export interface HelpInfo {
  dbName: string;
  idSample: string;
}

export interface DbInfo {
  nodes?: number;
  rels?: number;
  bytes?: number;
  layout?: string;
  storePath: string;
}

export interface DbBackup {
  name: string;
  path: string;
}

/** Embedded-database management (info, backup, restore, wipe). */
export interface DbManager {
  readonly kind: "embedded" | "server";
  info(): Promise<DbInfo>;
  listBackups(): Promise<DbBackup[]>;
  /** Clone the store to the project backups dir; returns the backup path. */
  backup(): Promise<string>;
  restore(backupPath: string): Promise<void>;
  wipe(): Promise<void>;
}

export interface GraphStore {
  readonly id: string;
  readonly displayName: string;
  readonly caps: SearchCaps;
  readonly schemaCaps: SchemaCaps;
  readonly help: HelpInfo;
  readonly targetHint: string;
  readonly syncLabel: string;

  getTarget(): string;
  setTarget(t: string): void | Promise<void>;
  /** Local (not yet synced) ids are client inventions; the backend recognises them. */
  isTempId(id: string): boolean;
  makeTempId(tag: string): string;

  loadSchema(): Promise<SchemaView>;
  hydrate(ids: string[]): Promise<{ nodes: GNode[]; links: GLink[] }>;
  neighbors(id: string, limit?: number, only?: { pred: string; back: boolean }): Promise<string[]>;
  shortest(a: string, b: string): Promise<string[]>;
  inspect(id: string): Promise<Inspection | null>;
  suggestValues(type: string | undefined, prop: SchemaProp, text: string): Promise<string[]>;
  sample(n?: number): Promise<string[]>;
  /** Run pattern searches; resolves to matching node ids. */
  search(patterns: Pattern[], limit: number): Promise<string[]>;
  sync(draft: SyncDraft): Promise<SyncResult>;
  deleteNode(id: string): Promise<void>;
  deleteEdge(source: string, target: string, pred: string): Promise<void>;
  /** Raw schema statements (DDL / Cypher DDL). */
  applySchema(statements: string[], what: string): Promise<void>;
  applySchemaDraft(draft: SchemaDraft): Promise<void>;
  /** Load the bundled sample graph into an empty database (optional per backend). */
  seedSample?(): Promise<void>;
  /** Live connection lines for Settings (sidecar ports, MCP endpoint…). Absent = nothing shown. */
  connectionStatus?(): string[];
  /** Database-MCP credential for the Agents panel (null = unavailable on this target). */
  dbMcpInfo?(): { url: string; user: string; pass: string; expiresAt?: string } | null;
  /** Embedded-database manager for the Data view (null = managed elsewhere). */
  database?(): DbManager | null;
  /** Bulk file importer for this backend (null hides the Import entry). */
  createImporter(): Importer | null;
}
