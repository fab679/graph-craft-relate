import type { EdgeInput, GroupInput, NodeInput } from "@graph-craft/canvas";

export interface TimeFilter {
  key: string;
  from: number;
  to: number;
}
export interface DeriveOpts {
  hiddenTypes: string[];
  hiddenRel: string[];
  time: TimeFilter | null;
  groups: GroupInput[];
  collapsed: Record<string, { x: number; y: number }>;
  /** group ids whose members are excluded (bubble + caption go with them) */
  hiddenGroups?: string[];
}

const DATE_RE = /^\d{4}(-\d{2}(-\d{2})?)?([T ]\d{2}:\d{2}.*)?$/;
export function parseDate(v: unknown): number | null {
  if (typeof v !== "string" || !DATE_RE.test(v.trim())) return null;
  const t = Date.parse(v.trim());
  return Number.isFinite(t) ? t : null;
}

export interface DateKey {
  key: string;
  min: number;
  max: number;
  values: number[];
}
/** property keys whose values look like dates (on nodes or relationships) */
export function dateKeys(nodes: Pick<NodeInput, "properties">[], edges: Pick<EdgeInput, "properties">[]): DateKey[] {
  const stats = new Map<string, { ok: number; all: number; values: number[] }>();
  const scan = (p?: Record<string, string>) => {
    for (const [k, v] of Object.entries(p ?? {})) {
      const s = stats.get(k) ?? { ok: 0, all: 0, values: [] };
      s.all++;
      const t = parseDate(v);
      if (t !== null) {
        s.ok++;
        s.values.push(t);
      }
      stats.set(k, s);
    }
  };
  for (const n of nodes) scan(n.properties);
  for (const e of edges) scan(e.properties);
  return [...stats.entries()]
    .filter(([, s]) => s.ok >= 2 && s.ok / s.all >= 0.6)
    .map(([key, s]) => ({ key, values: s.values, min: Math.min(...s.values), max: Math.max(...s.values) }));
}

/**
 * The graph the canvas actually shows: type / relationship / time filters applied and
 * collapsed groups replaced by one super-node each.
 */
export function deriveVisible(nodes: NodeInput[], edges: EdgeInput[], o: DeriveOpts): { nodes: NodeInput[]; edges: EdgeInput[] } {
  const inWindow = (p?: Record<string, string>) => {
    if (!o.time) return true;
    const t = parseDate(p?.[o.time.key]);
    return t === null || (t >= o.time.from && t <= o.time.to); // undated items always stay
  };
  const hiddenMembers = new Set((o.hiddenGroups ?? []).flatMap((id) => o.groups.find((g) => g.id === id)?.nodeIds ?? []));
  let out = nodes.filter((n) => !hiddenMembers.has(n.id) && !o.hiddenTypes.includes(n.type) && inWindow(n.properties));
  const present = new Set(out.map((n) => n.id));
  let outEdges = edges.filter((e) => present.has(e.source) && present.has(e.target) && !o.hiddenRel.includes(e.label ?? "") && inWindow(e.properties));

  const collapsedIds = Object.keys(o.collapsed);
  if (collapsedIds.length) {
    const owner = new Map<string, string>();
    const supers: NodeInput[] = [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const g of o.groups) {
      const at = o.collapsed[g.id];
      if (!at) continue;
      const members = g.nodeIds.filter((id) => present.has(id) && !owner.has(id));
      if (!members.length) continue;
      const sid = `group:${g.id}`;
      members.forEach((id) => owner.set(id, sid));
      supers.push({
        id: sid, label: `${g.name} (${members.length})`, type: "Group", color: g.color, icon: "star", x: at.x, y: at.y,
        properties: { members: String(members.length), names: members.slice(0, 8).map((m) => byId.get(m)?.label ?? m).join(", ") },
      });
    }
    out = [...out.filter((n) => !owner.has(n.id)), ...supers];
    const agg = new Map<string, EdgeInput & { n: number }>();
    const rest: EdgeInput[] = [];
    for (const e of outEdges) {
      const s = owner.get(e.source) ?? e.source;
      const t = owner.get(e.target) ?? e.target;
      if (s === t) continue; // inside one collapsed group
      if (s === e.source && t === e.target) {
        rest.push(e);
        continue;
      }
      const key = `${s}|${t}|${e.label ?? ""}`;
      const a = agg.get(key);
      if (a) a.n++;
      else agg.set(key, { id: `agg:${key}`, source: s, target: t, label: e.label, properties: {}, n: 1 });
    }
    outEdges = [...rest, ...[...agg.values()].map(({ n, ...e }) => ({ ...e, properties: { relationships: String(n) } }))];
  }
  return { nodes: out, edges: outEdges };
}
