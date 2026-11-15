import { LAYOUTS, type LayoutKind } from "@graph-craft/canvas";

const LAYOUT_NOTES: Record<LayoutKind, string> = {
  force: "Physics. Pinned nodes stay put.",
  atlas: "ForceAtlas2 physics. Hubs push apart.",
  circular: "One ring, grouped by type.",
  grid: "Even rows and columns.",
  radial: "Rings of hops around the selected node.",
  tree: "Top-down levels from the selection.",
  treeH: "Left-right levels from the selection.",
  concentric: "Highest-degree nodes in the middle.",
  cluster: "One cluster per node type.",
  bipartite: "Two-column split by link direction (useful for flows/bipartite structures).",
  geo: "Map pins for located nodes; the rest settle around them.",
  timeline: "Place nodes by date/time properties; undated nodes go to the side.",
};

export function LayoutPanel(p: {
  layout: LayoutKind;
  onLayout: (k: LayoutKind) => void;
  geoCount: number;
  total: number;
  basemap: boolean;
  setBasemap: (b: boolean) => void;
}) {
  return (
    <>
      <div className="choices" role="radiogroup" aria-label="Layout">
        {LAYOUTS.map((l) => (
          <button key={l.id} role="radio" aria-checked={p.layout === l.id} className="choice" onClick={() => p.onLayout(l.id)}>
            <b>{l.label}</b>
            <small>{LAYOUT_NOTES[l.id]}</small>
          </button>
        ))}
      </div>
      {p.layout === "geo" && (
        <div className="callout">
          <span>{p.geoCount} of {p.total} nodes have coordinates. Others settle around the map pins.</span>
          <label className="check"><input type="checkbox" checked={p.basemap} onChange={(e) => p.setBasemap(e.target.checked)} />Street map behind nodes</label>
        </div>
      )}
      {p.layout === "timeline" && (
        <p className="hint">Uses date-like properties (date, time, year, created, updated, start, end). Nodes without dates are placed to the side, grouped by type.</p>
      )}
      <button className="btn" onClick={() => p.onLayout(p.layout)}>Run again</button>
    </>
  );
}
