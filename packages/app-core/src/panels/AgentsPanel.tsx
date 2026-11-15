/** Agents panel: what connected agents currently see. Setup lives in Settings. */
export function AgentsPanel(p: {
  projectLabel: string;
  selCount: number;
  sceneNodes: number;
  sceneEdges: number;
  dirty: number;
  connected: boolean;
}) {
  const row = (label: string, value: string) => (
    <div className="layer" key={label}>
      <span className="grow">{label}</span>
      <span className="count">{value}</span>
    </div>
  );
  return (
    <>
      <h3 className="sub">What agents see</h3>
      <div className="stack">
        {row("Board", "canvas")}
        {row("Project", p.projectLabel || "—")}
        {row("Selected", String(p.selCount))}
        {row("Scene", `${p.sceneNodes} nodes · ${p.sceneEdges} links`)}
        {row("Unsynced", String(p.dirty))}
        {row("Bridge", p.connected ? "desktop" : "browser")}
      </div>
      <p className="hint">Agents share this canvas: selection, viewport and dirty state stay visible to them, and they wait instead of overwriting your edits.</p>
      <div className="row">
        <button
          type="button" className="btn"
          onClick={() => { location.hash = "#/settings"; }}
        >
          Open MCP setup
        </button>
      </div>
    </>
  );
}
