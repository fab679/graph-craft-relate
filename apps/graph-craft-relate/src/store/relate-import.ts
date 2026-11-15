/**
 * Relate bulk loader: UNWIND batches over a CypherRunner. Entities MERGE on
 * keys (safe rerun); relationships CREATE fresh. Labels materialize on write.
 */
import {
  keyOf, keyPropOf,
  type EntityModel, type Importer, type ImporterCaps, type ImportModel,
  type ImportSession, type RelModel, type TableProfile,
} from "@graph-craft/core";
import { ident } from "./cypher";

export type RunFn = (statement: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;

const sanitize = (v: unknown): unknown => {
  if (v === null || v === undefined || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v) && v.every((x) => x === null || ["string", "number", "boolean"].includes(typeof x))) return v;
  return JSON.stringify(v);
};

const baseCaps = {
  batchRows: 2000,
  batchPairs: 2000,
  mergeOnKey: true,
  note: "Entities merge on their key column (re-running is safe); relationships are created fresh each run. Writes commit per batch.",
};

class RelateImportSession implements ImportSession {
  constructor(private run: RunFn) {}

  async addEntities(entity: EntityModel, rows: Record<string, unknown>[]): Promise<Map<string, string>> {
    const key = keyPropOf(entity);
    const payload = rows.map((r, i) => ({
      i,
      k: keyOf(r[key]),
      props: Object.fromEntries(Object.entries(r).map(([c, v]) => [c, sanitize(v)])),
    })).filter((r) => r.k !== "");
    if (!payload.length) return new Map();
    const out = await this.run(
      `UNWIND $rows AS row MERGE (n:${ident(entity.label)} {${ident(key)}: row.k}) SET n += row.props RETURN row.i AS i, elementId(n) AS id`,
      { rows: payload },
    );
    const map = new Map<string, string>();
    for (const r of out) map.set(payload[Number(r.i)].k, String(r.id));
    return map;
  }

  async addRels(rel: RelModel, pairs: { fromId: string; toId: string; props: Record<string, unknown> }[]): Promise<number> {
    if (!pairs.length) return 0;
    const withFacets = pairs.some((x) => Object.keys(x.props).length);
    await this.run(
      withFacets
        ? `UNWIND $pairs AS p MATCH (a), (b) WHERE elementId(a) = p.from AND elementId(b) = p.to CREATE (a)-[r:${ident(rel.type)}]->(b) SET r = p.props`
        : `UNWIND $pairs AS p MATCH (a), (b) WHERE elementId(a) = p.from AND elementId(b) = p.to CREATE (a)-[r:${ident(rel.type)}]->(b)`,
      { pairs: pairs.map((x) => ({ from: x.fromId, to: x.toId, props: x.props })) },
    );
    return pairs.length;
  }

  async rollback(ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += 2000) {
      await this.run(`MATCH (n) WHERE elementId(n) IN $ids DETACH DELETE n`, { ids: ids.slice(i, i + 2000) });
    }
  }
}

export function createRelateImporter(run: RunFn, opts?: { loadCsv?: boolean }): Importer {
  const caps: ImporterCaps = { ...baseCaps, loadCsv: opts?.loadCsv ?? false };
  return {
    caps,
    begin: async (_model: ImportModel, _profiles: TableProfile[]) => new RelateImportSession(run),
  };
}
