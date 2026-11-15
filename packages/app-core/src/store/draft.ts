/** Collect the pre-save schema review from unsynced work (both backends). */
import type { GLink, GNode, NodeEdit, SchemaCaps, SchemaDraft, SchemaView } from "./types";
import { inferValueType, strVal } from "./values";

export function buildSchemaDraft(
  schema: SchemaView,
  caps: SchemaCaps,
  input: { nodes: GNode[]; newNodes: GNode[]; newEdges: GLink[]; nodeEdits: Record<string, NodeEdit>; propTypes?: Record<string, string> },
): SchemaDraft | null {
  const { nodes, newNodes, newEdges, nodeEdits } = input;
  const knownTypes = new Set(schema.types);
  const knownPreds = new Set(schema.props.map((p) => p.name));
  const newTypeFields = new Map<string, Set<string>>();
  const typeGains = new Map<string, Set<string>>();
  const samples = new Map<string, unknown[]>();
  const sample = (k: string, val: unknown) => {
    if (!samples.has(k)) samples.set(k, []);
    if (samples.get(k)!.length < 5) samples.get(k)!.push(val);
  };
  const ensure = (m: Map<string, Set<string>>, k: string) => {
    if (!m.has(k)) m.set(k, new Set());
    return m.get(k)!;
  };
  for (const n of newNodes) {
    const bucket = knownTypes.has(n.cat) ? typeGains : newTypeFields;
    const fs = ensure(bucket, n.cat);
    for (const [k, val] of Object.entries(n.props)) {
      if (!knownTypes.has(n.cat)) fs.add(k);
      else if (!knownPreds.has(k)) fs.add(k);
      if (!knownPreds.has(k)) sample(k, val);
    }
  }
  const newRels = new Set<string>();
  for (const e of newEdges) {
    if (knownPreds.has(e.pred)) continue;
    newRels.add(e.pred);
    for (const id of [e.source, e.target]) {
      const c = nodes.find((n) => n.id === id)?.cat;
      if (c) ensure(knownTypes.has(c) ? typeGains : newTypeFields, c).add(e.pred);
    }
  }
  for (const [id, ed] of Object.entries(nodeEdits)) {
    const c = nodes.find((n) => n.id === id)?.cat;
    for (const [k, val] of Object.entries(ed.set)) {
      if (knownPreds.has(k)) continue;
      sample(k, val);
      if (c) ensure(knownTypes.has(c) ? typeGains : newTypeFields, c).add(k);
    }
  }
  const types = [
    ...[...newTypeFields.entries()].map(([name, fs]) => ({ name, isNew: true, preds: [...fs], existing: 0, on: true })),
    ...[...typeGains.entries()].filter(([, fs]) => fs.size).map(([name, fs]) => ({ name, isNew: false, preds: [...fs], existing: (schema.fields[name] ?? []).length, on: true })),
  ].filter((t) => t.preds.length);
  const preds = [
    ...[...samples.keys()].map((name) => {
      const picked = input.propTypes?.[name];
      const t = picked && caps.scalarTypes.includes(picked) ? picked : inferValueType(samples.get(name)!);
      return { name, type: t, indexes: [...caps.defaultIndexes(t)], rev: false, on: true, list: false, sample: strVal(samples.get(name)![0]) };
    }),
    ...[...newRels].map((name) => ({ name, type: caps.edgeType, indexes: [] as string[], rev: true, on: true, list: true, sample: "" })),
  ];
  return types.length || preds.length ? { types, preds } : null;
}
