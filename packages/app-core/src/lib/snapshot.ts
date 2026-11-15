/** Scene snapshot helpers (pure, worker/test-safe). */

export interface SnapshotData {
  nodes: { id: string; cat: string; props: Record<string, unknown> }[];
  edges: { source: string; target: string; pred: string; facets?: Record<string, unknown> }[];
}

/** Keep only the checked property keys (export redaction). */
export function filterSnapshot(snap: SnapshotData, nodeProps: string[], edgeProps: string[]): SnapshotData {
  const n = new Set(nodeProps);
  const e = new Set(edgeProps);
  const pick = (props: Record<string, unknown>, keep: Set<string>) =>
    Object.fromEntries(Object.entries(props).filter(([k]) => keep.has(k)));
  return {
    nodes: snap.nodes.map((x) => ({ ...x, props: pick(x.props, n) })),
    edges: snap.edges.map((x) => ({ ...x, facets: x.facets ? pick(x.facets, e) : undefined })),
  };
}

/** Sorted union of property keys across scene nodes / edge facets. */
export function snapshotPropKeys(
  nodes: { props: Record<string, unknown> }[],
  edges: { facets?: Record<string, unknown> }[],
): { nodeKeys: string[]; edgeKeys: string[] } {
  const nk = new Set<string>();
  const ek = new Set<string>();
  for (const n of nodes) for (const k of Object.keys(n.props ?? {})) nk.add(k);
  for (const e of edges) for (const k of Object.keys(e.facets ?? {})) ek.add(k);
  return { nodeKeys: [...nk].sort(), edgeKeys: [...ek].sort() };
}
