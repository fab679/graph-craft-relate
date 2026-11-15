/**
 * Import model canvas: entities as draggable nodes, relationships as edges,
 * with a collapsible data sidebar for linking columns to attributes
 * (key-type-value). Agents collaborate through get/setImportModel commands.
 */
import { useMemo, useRef, useState } from "react";
import { uid } from "../app/constants";
import { ComboBox } from "../panels/ComboBox";
import type { EntityModel, ImportModel, RelModel, TableProfile } from "./types";
import { autoAttrs, camelProp, suggestKeyColumn, validateImportModel } from "./model";

const W = 200, H = 76;

type Sel = { kind: "node" | "rel"; id: string } | null;

const PAL = ["#4c8bf5", "#4ade80", "#ffc94d", "#f783ac", "#b197fc", "#3bc9db"];

export function ModelCanvas(p: {
  model: ImportModel;
  profiles: TableProfile[];
  sources: { id: string; name: string }[];
  scalarTypes: string[];
  onChange: (m: ImportModel) => void;
}) {
  const [sel, setSel] = useState<Sel>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [openDs, setOpenDs] = useState<string | null>(p.sources[0]?.id ?? null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const byId = useMemo(() => new Map(p.model.entities.map((e) => [e.id, e])), [p.model.entities]);
  const profOf = (sourceId: string) => p.profiles.find((t) => t.sourceId === sourceId);
  const nameOf = (sourceId: string) => p.sources.find((s) => s.id === sourceId)?.name ?? sourceId;
  const posOf = (e: EntityModel, i: number) => ({ x: e.x ?? 120 + (i % 3) * 280, y: e.y ?? 110 + Math.floor(i / 3) * 190 });
  const effAttrs = (e: EntityModel) =>
    e.attrs ?? autoAttrs((profOf(e.sourceId)?.columns ?? []).map((c) => ({ name: c.name, type: c.type })));

  const patchEntity = (id: string, patch: Partial<EntityModel>) =>
    p.onChange({
      ...p.model,
      entities: p.model.entities.map((e) => {
        if (e.id !== id) return e;
        const next = { ...e, ...patch };
        if (patch.attrs) next.columns = patch.attrs.map((a) => a.column);
        return next;
      }),
    });
  const patchRel = (id: string, patch: Partial<RelModel>) =>
    p.onChange({ ...p.model, rels: p.model.rels.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const deleteEntity = (id: string) => {
    setSel((s) => (s?.kind === "node" && s.id === id ? null : s));
    p.onChange({
      entities: p.model.entities.filter((e) => e.id !== id),
      rels: p.model.rels.filter((r) => r.from !== id && r.to !== id),
    });
  };
  const deleteRel = (id: string) => {
    setSel((s) => (s?.kind === "rel" && s.id === id ? null : s));
    p.onChange({ ...p.model, rels: p.model.rels.filter((r) => r.id !== id) });
  };

  const addEntity = () => {
    const d = p.sources[0];
    const n = p.model.entities.length;
    const id = uid("im");
    p.onChange({
      ...p.model,
      entities: [...p.model.entities, {
        id, sourceId: d?.id ?? "", label: `Label${n + 1}`, key: "", columns: [],
        kind: "file", reason: "added by hand", attrs: [],
        x: 120 + (n % 3) * 280, y: 110 + Math.floor(n / 3) * 190,
      }],
    });
    setSel({ kind: "node", id });
  };
  const addRel = () => {
    const nodes = p.model.entities;
    if (!nodes.length) return;
    const from = (sel?.kind === "node" && byId.get(sel.id)) || nodes[0];
    const to = nodes.find((n) => n.id !== from.id) ?? from;
    const id = uid("imr");
    p.onChange({
      ...p.model,
      rels: [...p.model.rels, {
        id, type: "RELATES_TO", from: from.id, to: to.id,
        via: { sourceId: from.sourceId, fromCol: "", toCol: "" },
        direction: "out", matchPct: 0, reason: "added by hand",
      }],
    });
    setSel({ kind: "rel", id });
  };
  const autoFill = (id: string) => {
    const e = byId.get(id);
    if (!e) return;
    const cols = (profOf(e.sourceId)?.columns ?? []).map((c) => ({ name: c.name, type: c.type }));
    const have = new Map((e.attrs ?? []).map((a) => [a.column, a]));
    const attrs = cols.map((c) => have.get(c.name) ?? { column: c.name, prop: camelProp(c.name) || c.name, type: c.type });
    patchEntity(id, { key: e.key || suggestKeyColumn(cols.map((c) => c.name)), attrs });
  };
  const linkColumn = (sourceId: string, column: string, colType: string) => {
    if (sel?.kind !== "node") return;
    const e = byId.get(sel.id);
    if (!e || e.sourceId !== sourceId || e.kind !== "file") return;
    const attrs = effAttrs(e);
    if (attrs.some((a) => a.column === column)) return;
    patchEntity(e.id, { attrs: [...attrs, { column, prop: camelProp(column) || column, type: colType }] });
  };

  const selEntity = sel?.kind === "node" ? byId.get(sel.id) ?? null : null;
  const selRel = sel?.kind === "rel" ? p.model.rels.find((r) => r.id === sel.id) ?? null : null;
  const problems = validateImportModel(p.model);

  const onNodePointerDown = (ev: React.PointerEvent<SVGGElement>, id: string, i: number) => {
    if ((ev.target as Element).closest("[data-nodedel]")) return;
    setSel({ kind: "node", id });
    const pos = posOf(byId.get(id)!, i);
    drag.current = { id, dx: ev.clientX - pos.x, dy: ev.clientY - pos.y };
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
  };
  const onNodePointerMove = (ev: React.PointerEvent<SVGGElement>) => {
    const d = drag.current;
    if (!d) return;
    patchEntity(d.id, { x: Math.max(8, ev.clientX - d.dx), y: Math.max(8, ev.clientY - d.dy) });
  };
  const onNodePointerUp = () => { drag.current = null; };

  const dsOpts = p.sources.map((d) => ({ value: d.id, label: d.name }));
  const nodeOpts = p.model.entities.map((n) => ({ value: n.id, label: n.label || "unnamed" }));

  return (
    <div className="im-wrap">
      {!collapsed && (
        <aside className="im-side" aria-label="Data sources">
          <h4 className="sub">Data</h4>
          {p.sources.map((d) => {
            const prof = profOf(d.id);
            const open = openDs === d.id;
            return (
              <div key={d.id} className="stack">
                <button
                  type="button" className="pick-row" data-on={open ? "true" : undefined}
                  aria-expanded={open} onClick={() => setOpenDs(open ? null : d.id)}
                >
                  <span className="pick-name grow">{d.name}</span>
                  <span className="count">{prof ? `${prof.rows} rows` : ""}</span>
                </button>
                {open && (prof?.columns ?? []).map((c) => (
                  <button
                    key={c.name} type="button" className="pick-row im-col"
                    title={sel?.kind === "node" ? `Link ${c.name} to the selected node` : "Select a node, then click a column to link it"}
                    onClick={() => linkColumn(d.id, c.name, c.type)}
                  >
                    <span className="pick-name">{c.name}</span>
                    <code className="type-chip">{c.type}</code>
                    <span className="pick-sample">{c.samples[0] ?? ""}</span>
                  </button>
                ))}
              </div>
            );
          })}
          {!p.sources.length && <p className="hint">No sources staged.</p>}
        </aside>
      )}
      <div className="im-main">
        <div className="im-toolbar">
          <button type="button" className="btn sm" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? "Show data" : "Hide data"}
          </button>
          <button type="button" className="btn sm" onClick={addEntity}>+ Node</button>
          <button type="button" className="btn sm" disabled={!p.model.entities.length} onClick={addRel}>+ Relationship</button>
          <button type="button" className="btn sm" disabled={!selEntity} onClick={() => selEntity && autoFill(selEntity.id)}>Auto-fill selected</button>
        </div>
        <div className="im-canvas-wrap">
          <svg className="im-canvas manifest-sketch" width={1400} height={640} role="img" aria-label="Import model canvas">
            {p.model.rels.map((r) => {
              const a = p.model.entities.findIndex((e) => e.id === r.from);
              const b = p.model.entities.findIndex((e) => e.id === r.to);
              if (a < 0 || b < 0) return null;
              const pa = posOf(p.model.entities[a], a), pb = posOf(p.model.entities[b], b);
              const x1 = pa.x + W, y1 = pa.y + H / 2, x2 = pb.x, y2 = pb.y + H / 2;
              const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
              const isSel = sel?.kind === "rel" && sel.id === r.id;
              return (
                <g key={r.id} className="m-rel" data-selected={isSel ? "true" : undefined} onClick={() => setSel({ kind: "rel", id: r.id })}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={isSel ? 3 : 1.6} />
                  <polygon points={`${x2 - 9},${y2 - 4} ${x2 - 9},${y2 + 4} ${x2},${y2}`} />
                  <text x={mx} y={my - 8} textAnchor="middle" className="m-type">{r.type}</text>
                  <circle cx={mx} cy={my + 12} r={8} className="m-del" onClick={(e) => { e.stopPropagation(); deleteRel(r.id); }} />
                  <text x={mx} y={my + 15} textAnchor="middle" className="m-del-x" onClick={(e) => { e.stopPropagation(); deleteRel(r.id); }}>✕</text>
                </g>
              );
            })}
            {p.model.entities.map((e, i) => {
              const at = posOf(e, i);
              const isSel = sel?.kind === "node" && sel.id === e.id;
              const nAttrs = (e.attrs ?? []).length;
              return (
                <g
                  key={e.id} className="m-node im-node" data-selected={isSel ? "true" : undefined}
                  transform={`translate(${at.x},${at.y})`}
                  onPointerDown={(ev) => onNodePointerDown(ev, e.id, i)}
                  onPointerMove={onNodePointerMove}
                  onPointerUp={onNodePointerUp}
                >
                  <rect width={W} height={H} rx={12} />
                  <circle cx={18} cy={20} r={6} fill={PAL[i % PAL.length]} />
                  <text x={32} y={25} className="m-label">{e.label || "unnamed"}</text>
                  <text x={10} y={44} className="m-sub">★ {e.key || "no key"} · {nAttrs || e.columns.length} attrs</text>
                  <text x={10} y={60} className="m-sub">{nameOf(e.sourceId)}{e.kind === "categorical" ? " · split" : ""}</text>
                  <text x={W - 10} y={18} textAnchor="end" className="m-del-x" data-nodedel="true" onClick={() => deleteEntity(e.id)}>✕</text>
                  <title>{e.reason || e.label}</title>
                </g>
              );
            })}
          </svg>
        </div>

        {selEntity && (
          <div className="stack">
            <div className="row">
              <input className="field slim grow" aria-label="Entity label" value={selEntity.label} onChange={(e) => patchEntity(selEntity.id, { label: e.target.value })} />
              <div style={{ width: 180, flex: "none" }}>
                <ComboBox value={selEntity.sourceId} options={dsOpts} onChange={(v) => patchEntity(selEntity.id, { sourceId: v })} ariaLabel="Built from" />
              </div>
              <div className="seg" role="radiogroup" aria-label="Entity kind">
                <button role="radio" aria-checked={selEntity.kind !== "categorical"} onClick={() => patchEntity(selEntity.id, { kind: "file" })}>File</button>
                <button role="radio" aria-checked={selEntity.kind === "categorical"} onClick={() => patchEntity(selEntity.id, { kind: "categorical" })}>Split</button>
              </div>
            </div>
            <div className="row">
              <div className="grow">
                <ComboBox
                  value={selEntity.key}
                  options={(profOf(selEntity.sourceId)?.columns ?? []).map((c) => ({ value: c.name, label: `★ ${c.name}` }))}
                  onChange={(key) => patchEntity(selEntity.id, { key })} ariaLabel={`Key for ${selEntity.label}`}
                />
              </div>
              {selEntity.kind === "categorical" && (
                <div className="grow">
                  <ComboBox
                    value={selEntity.fromColumn ?? ""}
                    options={(profOf(selEntity.sourceId)?.columns ?? []).map((c) => ({ value: c.name, label: c.name }))}
                    onChange={(fromColumn) => patchEntity(selEntity.id, { fromColumn })} ariaLabel="Split column"
                  />
                </div>
              )}
            </div>
            {selEntity.kind === "file" ? (
              <div className="im-attrs">
                <div className="im-attr im-attr-head"><span>Column</span><span>Property</span><span>Type</span><span /></div>
                {effAttrs(selEntity).map((a) => (
                  <div key={a.column} className="im-attr">
                    <span className="pick-name">{a.column}</span>
                    <input
                      className="field slim" aria-label={`Property for ${a.column}`} value={a.prop}
                      onChange={(e2) => patchEntity(selEntity.id, { attrs: effAttrs(selEntity).map((x) => (x.column === a.column ? { ...x, prop: e2.target.value } : x)) })}
                    />
                    <select
                      className="field slim" aria-label={`Type for ${a.column}`} value={a.type}
                      onChange={(e2) => patchEntity(selEntity.id, { attrs: effAttrs(selEntity).map((x) => (x.column === a.column ? { ...x, type: e2.target.value } : x)) })}
                    >
                      <option value="">auto</option>
                      {p.scalarTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <button
                      className="x" aria-label={`Drop ${a.column}`}
                      onClick={() => patchEntity(selEntity.id, { attrs: effAttrs(selEntity).filter((x) => x.column !== a.column) })}
                    >✕</button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="hint">Split entities take values straight from the split column; attributes follow it.</p>
            )}
          </div>
        )}

        {selRel && (
          <div className="stack">
            <div className="row">
              <input className="field slim grow" aria-label="Relationship type" value={selRel.type} onChange={(e) => patchRel(selRel.id, { type: e.target.value })} />
              <button className="mini" title="Flip direction" onClick={() => patchRel(selRel.id, { from: selRel.to, to: selRel.from, via: selRel.via ? { ...selRel.via, fromCol: selRel.via.toCol, toCol: selRel.via.fromCol } : selRel.via })}>⇄</button>
              <button className="mini" title="Delete relationship" onClick={() => deleteRel(selRel.id)}>delete</button>
            </div>
            <div className="row">
              <div className="grow">
                <ComboBox value={selRel.from} options={nodeOpts} onChange={(v) => patchRel(selRel.id, { from: v })} ariaLabel="From entity" />
              </div>
              <div className="grow">
                <ComboBox value={selRel.to} options={nodeOpts} onChange={(v) => patchRel(selRel.id, { to: v })} ariaLabel="To entity" />
              </div>
              <div className="grow">
                <ComboBox value={selRel.via?.sourceId ?? ""} options={dsOpts} onChange={(v) => patchRel(selRel.id, { via: { sourceId: v, fromCol: "", toCol: "" } })} ariaLabel="Rows from" />
              </div>
            </div>
            <div className="row">
              <div className="grow">
                <ComboBox
                  value={selRel.via?.fromCol ?? ""}
                  options={(profOf(selRel.via?.sourceId ?? "")?.columns ?? []).map((c) => ({ value: c.name, label: c.name }))}
                  onChange={(v) => patchRel(selRel.id, { via: { ...(selRel.via ?? { sourceId: "", toCol: "" }), fromCol: v } as RelModel["via"] })} ariaLabel="From key column"
                />
              </div>
              <div className="grow">
                <ComboBox
                  value={selRel.via?.toCol ?? ""}
                  options={(profOf(selRel.via?.sourceId ?? "")?.columns ?? []).map((c) => ({ value: c.name, label: c.name }))}
                  onChange={(v) => patchRel(selRel.id, { via: { ...(selRel.via ?? { sourceId: "", fromCol: "" }), toCol: v } as RelModel["via"] })} ariaLabel="To key column"
                />
              </div>
            </div>
          </div>
        )}

        {!sel && <p className="hint">Click a node or edge to edit it. Drag nodes to arrange the model.</p>}
        {!!problems.length && (
          <div role="alert" className="stack">
            {problems.map((x) => <p key={x} className="hint" style={{ color: "var(--danger)" }}>{x}</p>)}
          </div>
        )}
      </div>
    </div>
  );
}
