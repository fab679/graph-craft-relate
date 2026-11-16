import { useRef } from "react";
import { Icon } from "../icons";

export interface SceneEntry {
  name: string;
  ids: string[];
}

export function ScenesPanel(p: {
  scenes: SceneEntry[];
  sceneName: string;
  setSceneName: (s: string) => void;
  notes?: string;
  setNotes?: (s: string) => void;
  canSave: boolean;
  onSave: () => void;
  onCopyLink: () => void;
  onLoad: (s: SceneEntry) => void;
  onDelete: (s: SceneEntry) => void;
  canExport: boolean;
  onPNG: () => void;
  onSVG: () => void;
  onExportPerspective?: () => void;
  onImportPerspective?: (file: File, mode?: "replace" | "merge") => void;
  onImport?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <label className="stack"><small>Save the current perspective</small>
        <input className="field" placeholder="Scene name" value={p.sceneName} onChange={(e) => p.setSceneName(e.target.value)} />
      </label>
      {p.setNotes && (
        <label className="stack"><small>Notes / provenance (saved with perspective)</small>
          <textarea className="field" rows={3} placeholder="What this view shows, sources, decisions…" value={p.notes || ""} onChange={(e) => p.setNotes!(e.target.value)} />
        </label>
      )}
      <div className="row">
        <button className="btn primary" disabled={!p.canSave} onClick={p.onSave} title={p.canSave ? "Save this perspective" : "Add nodes to the canvas first"}>Save</button>
        <button className="btn" disabled={!p.canSave} onClick={p.onCopyLink} title={p.canSave ? "Copy a link to this view" : "Add nodes to the canvas first"}>Copy link</button>
      </div>
      {!p.canSave && <p className="hint">Add nodes to the canvas to save or export a scene.</p>}
      <h3 className="sub">Saved scenes</h3>
      {!p.scenes.length && <p className="hint">Nothing saved yet. Positions and view settings are stored.</p>}
      {p.scenes.map((s) => (
        <div key={s.name} className="layer">
          <button className="cat-name grow" title={`Load ${s.name}`} onClick={() => p.onLoad(s)}>{s.name}</button>
          <span className="count">{s.ids.length} nodes</span>
          <button className="x" aria-label={`Delete ${s.name}`} onClick={() => p.onDelete(s)}>
            <Icon name="close" size={14} strokeWidth={1.8} />
          </button>
        </div>
      ))}
      <h3 className="sub">Export current view</h3>
      <div className="row">
        <button className="btn" disabled={!p.canExport} onClick={p.onPNG} title={p.canExport ? "Export PNG" : "Add nodes to the canvas first"}>PNG</button>
        <button className="btn" disabled={!p.canExport} onClick={p.onSVG} title={p.canExport ? "Export SVG" : "Add nodes to the canvas first"}>SVG</button>
        {p.onExportPerspective && <button className="btn" disabled={!p.canExport} onClick={p.onExportPerspective} title={p.canExport ? "Save a .graphcraftrelate file" : "Add nodes to the canvas first"}>Scene file…</button>}
      </div>
      <p className="hint">Perspective JSON saves nodes, layout positions, groups, and styling so it can be shared or reloaded.</p>
      {p.onImportPerspective && (
        <div className="row" style={{ marginTop: 6 }}>
          <input ref={fileRef} type="file" accept=".graphcraftrelate,.perspective.json,.json,application/json" style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onImportPerspective!(f, "replace"); e.currentTarget.value = ""; }} />
          <button className="btn" onClick={() => fileRef.current?.click()}>Import (replace)…</button>
          <button className="btn" onClick={() => {
            const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".graphcraftrelate,.perspective.json,.json,application/json";
            inp.onchange = () => { const f = inp.files?.[0]; if (f) p.onImportPerspective!(f, "merge"); };
            inp.click();
          }}>Import (merge)…</button>
        </div>
      )}
      {p.onImport && (
        <>
          <h3 className="sub">Import data</h3>
          <p className="hint">CSV import lands in a future release.</p>
        </>
      )}
    </>
  );
}
