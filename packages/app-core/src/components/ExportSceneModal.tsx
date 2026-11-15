import { useState } from "react";
import type { SceneExportOpts } from "../hooks/useScenes";

/** Scene export options: what travels in the .graphcraftrelate file. */
export function ExportSceneModal(p: {
  filename: string;
  nodeKeys: string[];
  edgeKeys: string[];
  onClose: () => void;
  onExport: (opts: SceneExportOpts, filename: string) => void;
}) {
  const [name, setName] = useState(p.filename);
  const [opts, setOpts] = useState<SceneExportOpts>({ positions: true, view: true, styles: true, groups: true, props: false });
  const [nodeProps, setNodeProps] = useState<string[]>(() => [...p.nodeKeys]);
  const [edgeProps, setEdgeProps] = useState<string[]>(() => [...p.edgeKeys]);
  const tog = (k: "positions" | "view" | "styles" | "groups" | "props") => setOpts((o) => ({ ...o, [k]: !o[k] }));
  const row = (k: "positions" | "view" | "styles" | "groups" | "props", label: string, hint?: string) => (
    <label className="check" key={k}>
      <input type="checkbox" checked={opts[k]} onChange={() => tog(k)} />
      <span>{label}{hint ? <span className="hint"> — {hint}</span> : null}</span>
    </label>
  );
  const keyGroup = (title: string, keys: string[], checked: string[], setChecked: (ks: string[]) => void) => (
    <div className="stack" key={title}>
      <small>{title} ({checked.length}/{keys.length})</small>
      <div className="row">
        <button type="button" className="mini" onClick={() => setChecked([...keys])}>all</button>
        <button type="button" className="mini" onClick={() => setChecked([])}>none</button>
      </div>
      <div className="im-attrs">
        {keys.map((k) => (
          <label className="check" key={k}>
            <input
              type="checkbox" checked={checked.includes(k)}
              onChange={() => setChecked(checked.includes(k) ? checked.filter((x) => x !== k) : [...checked, k])}
            />
            <span className="pick-name">{k}</span>
          </label>
        ))}
        {!keys.length && <p className="hint">No properties on the canvas.</p>}
      </div>
    </div>
  );
  return (
    <>
      <div className="stack">
        <small>File name</small>
        <input
          className="field" aria-label="File name" value={name}
          onChange={(e) => setName(e.target.value)} placeholder="scene"
        />
      </div>
      <div className="stack">
        <small>Include</small>
        {row("positions", "Node positions", "off = auto-layout on import")}
        {row("view", "Camera view")}
        {row("styles", "Styles and visibility", "colors, hidden types, layout")}
        {row("groups", "Groups")}
        {row("props", "Node properties and edge facets")}
      </div>
      {opts.props && (
        <>
          <p className="hint" role="note">Checked property values travel inside the file. Only share it with people who may see the data.</p>
          {keyGroup("Node properties", p.nodeKeys, nodeProps, setNodeProps)}
          {keyGroup("Relationship properties", p.edgeKeys, edgeProps, setEdgeProps)}
        </>
      )}
      <div className="row">
        <button className="btn" onClick={p.onClose}>Cancel</button>
        <button className="btn primary" onClick={() => p.onExport({ ...opts, nodeProps, edgeProps }, name.trim() || "scene")}>Export</button>
      </div>
    </>
  );
}
