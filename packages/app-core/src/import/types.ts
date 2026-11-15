/**
 * Import domain: sources, profiles, the inferred model, batches.
 * Backend-neutral; loaders live in the apps (`Importer` implementations).
 */

/** A staged source. The worker holds the bytes; the UI holds this card. */
export interface ImportSource {
  id: string;
  name: string;
  size: number;
  /** csv | tsv | json | jsonl (sniffed) */
  format: string;
}

export interface ColumnProfile {
  name: string;
  type: string;
  confidence: number;
  nullRatio: number;
  distinct: number;
  distinctRatio: number;
  samples: string[];
}

export interface TableProfile {
  sourceId: string;
  rows: number;
  columns: ColumnProfile[];
  delimiter?: string;
  truncated: boolean;
}

export interface JoinCandidate {
  left: { sourceId: string; column: string };
  right: { sourceId: string; column: string };
  /** 0..1 value overlap, smaller side */
  overlap: number;
  leftKey: boolean;
  rightKey: boolean;
  reason: string;
}

/** One attribute link: source column -> property name + scalar type. */
export interface AttrMap {
  column: string;
  prop: string;
  type: string;
}

/** One entity in the import model. */
export interface EntityModel {
  id: string;
  sourceId: string;
  label: string;
  /** key column (entity identity, MERGE/upsert anchor) */
  key: string;
  columns: string[];
  kind: "file" | "categorical";
  /** for categorical: the column whose distinct values become nodes */
  fromColumn?: string;
  /** why this entity was proposed */
  reason: string;
  /** key-type-value attribute links (absent = legacy 1:1 columns) */
  attrs?: AttrMap[];
  /** model-canvas position (UI-only) */
  x?: number;
  y?: number;
}

export interface RelModel {
  id: string;
  type: string;
  from: string;
  to: string;
  /** join backing this relationship (null = row-implied) */
  via: { sourceId: string; fromCol: string; toCol: string } | null;
  direction: "out";
  matchPct: number;
  reason: string;
}

export interface ImportModel {
  entities: EntityModel[];
  rels: RelModel[];
}

/** An open question the human or agent must resolve (never guessed). */
export interface ImportQuestion {
  id: string;
  text: string;
  options: string[];
}

export interface InferenceResult {
  model: ImportModel;
  joins: JoinCandidate[];
  questions: ImportQuestion[];
}

export interface PreviewCounts {
  entities: { id: string; label: string; count: number }[];
  rels: { id: string; type: string; count: number }[];
  sampled: boolean;
}

/** One entity batch: rows as plain objects keyed by column. */
export interface EntityBatch {
  entityId: string;
  rows: Record<string, unknown>[];
}

/** One relationship batch: key pairs resolved to ids by the loader. */
export interface RelBatch {
  relId: string;
  pairs: { fromKey: unknown; toKey: unknown; props: Record<string, unknown> }[];
}

export interface ImporterCaps {
  /** rows per entity batch */
  batchRows: number;
  /** pairs per relationship batch */
  batchPairs: number;
  /** MERGE/upsert on keys (safe rerun) vs blind CREATE */
  mergeOnKey: boolean;
  /** server-side LOAD CSV available (engine reads local files/URLs itself) */
  loadCsv: boolean;
  note: string;
}

/**
 * Backend loader session. The modal orchestrates: entities first (chunked),
 * then relationships resolved through the returned key maps.
 */
export interface ImportSession {
  addEntities(entity: EntityModel, rows: Record<string, unknown>[]): Promise<Map<string, string>>;
  addRels(rel: RelModel, pairs: { fromId: string; toId: string; props: Record<string, unknown> }[]): Promise<number>;
  /** Best-effort cleanup of a cancelled/failed import. */
  rollback?(ids: string[]): Promise<void>;
}

export interface Importer {
  readonly caps: ImporterCaps;
  /** Prepare the backend (schema pre-creation); returns the live session. */
  begin(model: ImportModel, profiles: TableProfile[]): Promise<ImportSession>;
}

export const keyOf = (v: unknown): string =>
  v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);

/** Property name holding the entity key after attribute mapping. */
export const keyPropOf = (e: Pick<EntityModel, "key" | "attrs">): string =>
  e.attrs?.find((a) => a.column === e.key)?.prop ?? e.key;
