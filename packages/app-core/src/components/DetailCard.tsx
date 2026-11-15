/** Floating details card: node inspector or relationship facet editor. */
import { useEffect, useRef, useState } from "react";
import { inferValueType, parseTypedValue, parseValue, strVal, validSchemaName, type GNode, type Inspection, type NodeEdit } from "../store";

export type EdgeSel = { source: string; target: string; pred: string };

export function DetailCard(p: {
  insp: Inspection | null;
  edgeSel: EdgeSel | null;
  at: { x: number; y: number } | null;
  color: (c: string) => string;
  caption: (n: GNode) => string;
  label: (id: string) => string;
  effectiveProps: (n: GNode) => Record<string, any>;
  propTypeOf: (key: string, val: unknown) => string;
  nodeEdits: Record<string, NodeEdit>;
  curEdgeFacets: () => Record<string, any> | null;
  scalarTypes: string[];
  setNodeProp: (id: string, key: string, val: unknown, type?: string) => void;
  delNodeProp: (id: string, key: string) => void;
  setEdgeFacet: (key: string, val: unknown, type?: string) => void;
  delEdgeFacet: (key: string) => void;
  copyVal: (val: unknown) => void;
  setEdgeSel: (e: EdgeSel | null) => void;
  closeInspector: () => void;
  show: (ids: Iterable<string>, select?: boolean) => void;
  expand: (ids: string[]) => void;
  setMsg: (m: string) => void;
}) {
  const [propEdit, setPropEdit] = useState<{ key: string; value: string } | null>(null);
  const [propAdd, setPropAdd] = useState<{ key: string; type: string; value: string } | null>(null);
  const [facetEdit, setFacetEdit] = useState<{ key: string; value: string } | null>(null);
  const [facetAdd, setFacetAdd] = useState<{ key: string; type: string; value: string } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; left: number; top: number; w: number; h: number } | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    setDragPos(null);
    dragRef.current = null;
  }, [p.insp?.node.id, p.edgeSel?.source, p.edgeSel?.target, p.edgeSel?.pred]);
  useEffect(() => {
    if (!p.insp && !p.edgeSel) setDragPos(null);
  }, [p.insp, p.edgeSel]);
  const onDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button,input,select,textarea,a")) return;
    const el = cardRef.current;
    if (!el) return;
    e.preventDefault();
    dragRef.current = {
      x: e.clientX, y: e.clientY,
      left: el.offsetLeft, top: el.offsetTop,
      w: el.offsetWidth, h: el.offsetHeight,
    };
    setDragPos({ x: el.offsetLeft, y: el.offsetTop });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const el = cardRef.current;
    if (!d || !el) return;
    const parent = el.offsetParent as HTMLElement | null;
    const pw = parent?.clientWidth ?? window.innerWidth;
    const ph = parent?.clientHeight ?? window.innerHeight;
    setDragPos({
      x: Math.max(0, Math.min(d.left + e.clientX - d.x, Math.max(0, pw - d.w))),
      y: Math.max(0, Math.min(d.top + e.clientY - d.y, Math.max(0, ph - d.h))),
    });
  };
  const onDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
  };
  const typeSelect = (value: string, onPick: (t: string) => void, label: string) => (
    <select
      className="prop-input prop-type" aria-label={label} value={value}
      onChange={(e) => onPick(e.target.value)}
    >
      <option value="">auto</option>
      {p.scalarTypes.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );
  const commitProp = () => {
    if (!propAdd || !insp) return;
    const k = propAdd.key.trim();
    if (!k) return;
    if (!validSchemaName(k)) return p.setMsg(`"${k}" is not a valid property name (letters, digits, underscore)`);
    const parsed = parseTypedValue(propAdd.value, propAdd.type);
    if (!parsed.ok) return p.setMsg(`Cannot add: ${parsed.error} for "${k}"`);
    p.setNodeProp(insp.node.id, k, parsed.value, propAdd.type || undefined);
    setPropAdd({ key: "", type: propAdd.type, value: "" });
  };
  const commitFacet = () => {
    if (!facetAdd) return;
    const k = facetAdd.key.trim();
    if (!k) return;
    if (!validSchemaName(k)) return p.setMsg(`"${k}" is not a valid property name (letters, digits, underscore)`);
    const parsed = parseTypedValue(facetAdd.value, facetAdd.type);
    if (!parsed.ok) return p.setMsg(`Cannot add: ${parsed.error} for "${k}"`);
    p.setEdgeFacet(k, parsed.value, facetAdd.type || undefined);
    setFacetAdd({ key: "", type: facetAdd.type, value: "" });
  };
  useEffect(() => { setPropEdit(null); setPropAdd(null); }, [p.insp?.node.id]);
  useEffect(() => { setFacetEdit(null); setFacetAdd(null); }, [p.edgeSel?.source, p.edgeSel?.target, p.edgeSel?.pred]); // eslint-disable-line react-hooks/exhaustive-deps
  const { insp, edgeSel } = p;
  if (!insp && !edgeSel) return null;

  // Keep an anchored card out of the legend's column on wide screens.
  const at = p.at;
  const left = at
    ? window.innerWidth > 1150
      ? Math.max(16, Math.min(at.x, window.innerWidth - 412 - 380 - 16))
      : at.x
    : undefined;
  const style = dragPos
    ? { left: dragPos.x, top: dragPos.y, right: "auto", bottom: "auto" }
    : at
      ? { left, top: at.y, right: "auto", bottom: "auto" }
      : undefined;
  return (
    <div
      ref={cardRef}
      className="detail-card"
      data-anchored={at || dragPos ? "true" : undefined}
      style={style}
    >
      {edgeSel ? (
        <>
          <div className="tabs" onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd} title="Drag to move">
            <span className="dt-grip" aria-hidden>⠿</span>
            <span className="dt-title" title={`${p.label(edgeSel.source)} — ${edgeSel.pred} → ${p.label(edgeSel.target)}`}>{p.label(edgeSel.source)} —{edgeSel.pred}→ {p.label(edgeSel.target)}</span>
            <button className="mini dt-x" title="Close" onClick={() => p.setEdgeSel(null)}>✕</button>
          </div>
          <div className="card">
            <h4>{edgeSel.pred}<small>relationship</small></h4>
            {Object.entries(p.curEdgeFacets() ?? {}).map(([k, val]) => (
              <div key={k} className="prop-row">
                {facetEdit?.key === k ? (
                  <>
                    <span className="pk">{k}</span>
                    <code className="type-chip">{inferValueType([parseValue(facetEdit.value)])}</code>
                    <input className="prop-input" autoFocus value={facetEdit.value} aria-label={`Value for ${k}`}
                      onChange={(e) => setFacetEdit({ key: k, value: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") { p.setEdgeFacet(k, parseValue(facetEdit.value)); setFacetEdit(null); } else if (e.key === "Escape") setFacetEdit(null); }} />
                    <button className="mini" title="Save" onClick={() => { p.setEdgeFacet(k, parseValue(facetEdit.value)); setFacetEdit(null); }}>save</button>
                    <button className="mini" title="Cancel" onClick={() => setFacetEdit(null)}>cancel</button>
                  </>
                ) : (
                  <>
                    <span className="pk">{k}</span><code className="type-chip">{inferValueType([val])}</code>
                    <span className="pv" title={strVal(val)}>{strVal(val)}</span>
                    <span className="row-btns">
                      <button className="mini" title="Edit" onClick={() => setFacetEdit({ key: k, value: strVal(val) })}>edit</button>
                      <button className="mini" title="Copy value" onClick={() => p.copyVal(val)}>copy</button>
                      <button className="mini" title="Remove" onClick={() => p.delEdgeFacet(k)}>del</button>
                    </span>
                  </>
                )}
              </div>
            ))}
            {!Object.keys(p.curEdgeFacets() ?? {}).length && !facetAdd && <p style={{ fontSize: 12, color: "var(--mut)" }}>No properties on this relationship yet.</p>}
            {facetAdd ? (
              <div className="prop-row">
                <input className="prop-input" autoFocus placeholder="key" aria-label="New facet name" value={facetAdd.key} onChange={(e) => setFacetAdd({ ...facetAdd, key: e.target.value })} />
                {typeSelect(facetAdd.type, (type) => setFacetAdd({ ...facetAdd, type }), "New facet type")}
                <input className="prop-input" placeholder="value" aria-label="New facet value" value={facetAdd.value}
                  onChange={(e) => setFacetAdd({ ...facetAdd, value: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter") commitFacet(); else if (e.key === "Escape") setFacetAdd(null); }} />
                <button className="mini" title="Add" disabled={!facetAdd.key.trim()} onClick={commitFacet}>add</button>
                <button className="mini" title="Done" onClick={() => setFacetAdd(null)}>done</button>
              </div>
            ) : (
              <div className="acts"><button className="btn alt" onClick={() => setFacetAdd({ key: "", type: "", value: "" })}>+ Property</button></div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="tabs" onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd} title="Drag to move">
            <span className="dt-grip" aria-hidden>⠿</span>
            <span className="dt-title">Details</span>
            <button className="mini dt-x" title="Close" onClick={p.closeInspector}>✕</button>
          </div>
          {insp && (
            <div className="card" style={{ borderColor: p.color(insp.node.cat) }}>
              <h4>
                <i style={{ background: p.color(insp.node.cat) }} />
                {p.caption(insp.node)}
                <small title={insp.node.labels?.join(" · ")}>
                  {insp.node.labels?.length ? insp.node.labels.join(" · ") : insp.node.cat}
                </small>
              </h4>
              {Object.entries(p.effectiveProps(insp.node)).map(([k, val]) => (
                <div key={k} className="prop-row">
                  {propEdit?.key === k ? (
                    <>
                      <span className="pk">{k}</span>
                      <code className="type-chip">{p.propTypeOf(k, parseValue(propEdit.value))}</code>
                      <input className="prop-input" autoFocus value={propEdit.value} aria-label={`Value for ${k}`}
                        onChange={(e) => setPropEdit({ key: k, value: e.target.value })}
                        onKeyDown={(e) => { if (e.key === "Enter") { p.setNodeProp(insp.node.id, k, parseValue(propEdit.value)); setPropEdit(null); } else if (e.key === "Escape") setPropEdit(null); }} />
                      <button className="mini" title="Save" onClick={() => { p.setNodeProp(insp.node.id, k, parseValue(propEdit.value)); setPropEdit(null); }}>save</button>
                      <button className="mini" title="Cancel" onClick={() => setPropEdit(null)}>cancel</button>
                    </>
                  ) : (
                    <>
                      <span className={p.nodeEdits[insp.node.id]?.set[k] !== undefined ? "pk edited" : "pk"}>{k}</span><code className="type-chip">{p.propTypeOf(k, val)}</code>
                      <span className="pv" title={strVal(val)}>{strVal(val)}</span>
                      <span className="row-btns">
                        <button className="mini" title="Edit" onClick={() => setPropEdit({ key: k, value: strVal(val) })}>edit</button>
                        <button className="mini" title="Copy value" onClick={() => p.copyVal(val)}>copy</button>
                        <button className="mini" title="Remove" onClick={() => p.delNodeProp(insp.node.id, k)}>del</button>
                      </span>
                    </>
                  )}
                </div>
              ))}
              {propAdd && insp ? (
                <div className="prop-row">
                  <input className="prop-input" autoFocus placeholder="key" aria-label="New property name" value={propAdd.key} onChange={(e) => setPropAdd({ ...propAdd, key: e.target.value })} />
                  {typeSelect(propAdd.type, (type) => setPropAdd({ ...propAdd, type }), "New property type")}
                  <input className="prop-input" placeholder="value" aria-label="New property value" value={propAdd.value}
                    onChange={(e) => setPropAdd({ ...propAdd, value: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") commitProp(); else if (e.key === "Escape") setPropAdd(null); }} />
                  <button className="mini" title="Add" disabled={!propAdd.key.trim()} onClick={commitProp}>add</button>
                  <button className="mini" title="Done" onClick={() => setPropAdd(null)}>done</button>
                </div>
              ) : (
                <div className="acts">
                  <button className="btn alt" onClick={() => setPropAdd({ key: "", type: "", value: "" })}>+ Property</button>
                  {insp && <><button className="btn alt" onClick={() => p.show([insp.node.id], true)}>Reveal</button> <button className="btn alt" onClick={() => p.expand([insp.node.id])}>Expand all</button></>}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
