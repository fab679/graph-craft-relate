/** Small scene chrome: empty state, sync pill, active-tool chip bar. */
import type { SelectShape, Tool } from "@graph-craft/canvas";
import { Icon } from "../icons";

export function EmptyScene(p: { onSample: () => void; onSearch: () => void }) {
  return (
    <div className="empty"><h2>Your scene is empty</h2>
      <div style={{ display: "flex", gap: 8 }}><button className="btn" onClick={p.onSample}>Show a graph snippet</button> <button className="btn alt" onClick={p.onSearch}>Search the graph</button></div>
    </div>
  );
}

export function SyncPill(p: { count: number; syncLabel: string; onSync: () => void; onDiscard: () => void }) {
  return (
    <div className="sync-pill" role="status" aria-label={`${p.count} unsynced change${p.count === 1 ? "" : "s"}`}>
      <button className="sync-btn" title={`${p.syncLabel} (${p.count} pending)`} onClick={p.onSync}>
        <span className="sync-ping" aria-hidden />
        <Icon name="sync" size={18} strokeWidth={2} />
        <span className="sync-count">{p.count}</span>
      </button>
      <button className="mini" title="Discard unsynced changes" onClick={p.onDiscard}>✕</button>
    </div>
  );
}

export function ToolChipBar(p: {
  tool: Tool;
  toolHint: string;
  shape: SelectShape;
  setShape: (s: SelectShape) => void;
  newRel: string;
  setNewRel: (s: string) => void;
}) {
  if (p.tool === "pointer") return null;
  return (
    <div className="chip-bar" role="status">
      <span>{p.toolHint}</span>
      {p.tool === "select" && (
        <div className="seg sm" role="radiogroup" aria-label="Selection shape">
          <button role="radio" aria-checked={p.shape === "box"} onClick={() => p.setShape("box")}>Box</button>
          <button role="radio" aria-checked={p.shape === "lasso"} onClick={() => p.setShape("lasso")}>Lasso</button>
        </div>
      )}
      {p.tool === "connect" && <input id="connect-rel-name" autoFocus className="field slim" style={{ width: 150 }} list="bloom-rels" aria-label="Relationship type to draw" placeholder="Relationship" value={p.newRel} onChange={(e) => p.setNewRel(e.target.value)} />}
    </div>
  );
}
