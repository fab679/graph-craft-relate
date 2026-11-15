import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { EDGE, type GNode, type SchemaView } from "../store";
import { Icon } from "../icons";
import { ComboBox } from "../panels/ComboBox";
import { useDialogBehavior } from "../panels/Pickers";

export interface NewRel {
  pred: string;
  dir: "out" | "in";
  target: string;
}

export interface NewNodePayload {
  type: string;
  label: string;
  props: { key: string; value: string; type?: string }[];
  rels: NewRel[];
}

/** Anchored creator card: everything starts empty, Cancel adds nothing. */
export function NodeCreator(p: {
  x: number;
  y: number;
  v: SchemaView;
  nodes: GNode[];
  labelOf: (id: string) => string;
  scalarTypes: string[];
  onSave: (n: NewNodePayload) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState("");
  const [label, setLabel] = useState("");
  const [props, setProps] = useState<{ key: string; type: string; value: string }[]>([]);
  const [rels, setRels] = useState<NewRel[]>([]);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const fields = p.v.fields[type] ?? [];
  const isLocation = !!type && (/loc|place|city|address|venue|geo|point|coord|site|region|country|map/i.test(type) || fields.some((f) => /^(lat|lng|latitude|longitude|loc)$/i.test(f)));
  useDialogBehavior(p.onClose);
  const host = useMemo(() => document.querySelector(".gc") ?? document.body, []);
  const relPreds = useMemo(
    () => [...new Set(p.v.props.filter((x) => x.type === EDGE).map((x) => x.name))],
    [p.v],
  );
  const pos = useMemo(() => {
    const w = 340, h = 440;
    return {
      left: Math.max(8, Math.min(window.innerWidth - w - 8, p.x + 16)),
      top: Math.max(8, Math.min(window.innerHeight - h - 8, p.y - 40)),
    };
  }, [p.x, p.y]);

  const setProp = (i: number, patch: Partial<{ key: string; type: string; value: string }>) =>
    setProps((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setRel = (i: number, patch: Partial<NewRel>) =>
    setRels((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return createPortal(
    <div className="creator" style={{ left: pos.left, top: pos.top }} role="dialog" aria-label="New node">
      <div className="gc-dialog-head">
        <h2>New node</h2>
        <button className="x" aria-label="Cancel" onClick={p.onClose}>
          <Icon name="close" size={16} strokeWidth={1.8} />
        </button>
      </div>
      <div className="gc-dialog-body">
        <label className="stack"><small>Type</small>
          <ComboBox
            value={type}
            options={p.v.types.map((t) => ({ value: t, label: t }))}
            onChange={setType}
            ariaLabel="Node type"
            placeholder="Pick or create a type…"
            allowCustom
            customLabel={(s) => `New type "${s}"`}
          />
        </label>
        <label className="stack"><small>Label</small>
          <input className="field" value={label} placeholder="Auto" aria-label="Node label" onChange={(e) => setLabel(e.target.value)} />
        </label>
        <h4 className="sub">Properties</h4>
        {props.map((r, i) => (
          <div key={i} className="row">
            <input className="field slim grow" placeholder="key" aria-label="Property name" value={r.key} onChange={(e) => setProp(i, { key: e.target.value })} />
            <select
              className="field slim" style={{ flex: "0 1 92px", minWidth: 0 }} aria-label="Property type"
              value={r.type} onChange={(e) => setProp(i, { type: e.target.value })}
            >
              <option value="">auto</option>
              {p.scalarTypes.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input className="field slim grow" placeholder="value" aria-label="Property value" value={r.value} onChange={(e) => setProp(i, { value: e.target.value })} />
            <button className="x" aria-label="Remove property" onClick={() => setProps((rows) => rows.filter((_, j) => j !== i))}>
              <Icon name="close" size={14} strokeWidth={1.8} />
            </button>
          </div>
        ))}
        <div className="row"><button className="btn sm" onClick={() => setProps((rows) => [...rows, { key: "", type: "", value: "" }])}>+ Property</button></div>
        {isLocation && (
          <>
            <h4 className="sub">Location</h4>
            <div className="row">
              <input className="field slim grow" placeholder="latitude" aria-label="Latitude" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
              <input className="field slim grow" placeholder="longitude" aria-label="Longitude" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
            </div>
            <p className="hint">Pins this node on the map layout.</p>
          </>
        )}
        <h4 className="sub">Relationships</h4>
        {rels.map((r, i) => (
          <div key={i} className="stack">
            <div className="row">
              <div className="seg sm" role="radiogroup" aria-label="Direction">
                <button role="radio" aria-checked={r.dir === "out"} title="New node → target" onClick={() => setRel(i, { dir: "out" })}>→</button>
                <button role="radio" aria-checked={r.dir === "in"} title="Target → new node" onClick={() => setRel(i, { dir: "in" })}>←</button>
              </div>
              <div className="grow">
                <ComboBox
                  value={r.pred}
                  options={relPreds.map((x) => ({ value: x, label: x }))}
                  onChange={(pred) => setRel(i, { pred })}
                  ariaLabel="Relationship type"
                  placeholder="Relation…"
                />
              </div>
              <button className="x" aria-label="Remove relationship" onClick={() => setRels((rows) => rows.filter((_, j) => j !== i))}>
                <Icon name="close" size={14} strokeWidth={1.8} />
              </button>
            </div>
            <ComboBox
              value={r.target}
              options={p.nodes.map((n) => ({ value: n.id, label: p.labelOf(n.id), hint: n.cat }))}
              onChange={(target) => setRel(i, { target })}
              ariaLabel="Target node"
              placeholder="Target node…"
            />
          </div>
        ))}
        <div className="row"><button className="btn sm" onClick={() => setRels((rows) => [...rows, { pred: "", dir: "out", target: "" }])}>+ Relationship</button></div>
        <div className="row">
          <button className="btn" onClick={p.onClose}>Cancel</button>
          <button
            className="btn primary"
            disabled={!type}
            onClick={() => p.onSave({
              type,
              label: label.trim(),
              props: [
                ...props,
                ...(isLocation && lat.trim() ? [{ key: "lat", value: lat.trim() }] : []),
                ...(isLocation && lng.trim() ? [{ key: "lng", value: lng.trim() }] : []),
              ],
              rels,
            })}
          >
            Add to scene
          </button>
        </div>
      </div>
    </div>,
    host,
  );
}
