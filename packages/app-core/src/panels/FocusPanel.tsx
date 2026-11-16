export function FocusPanel(p: {
  hops: number;
  setHops: (n: number) => void;
  hide: boolean;
  setHide: (b: boolean) => void;
  hasNode: boolean;
  selCount: number;
  onNeighbours: () => void;
  onInvert: () => void;
  onClear: () => void;
  onKeep: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <div className="slider">
        <span>Neighbourhood depth <b>{p.hops === 0 ? "off" : `${p.hops} hop${p.hops > 1 ? "s" : ""}`}</b></span>
        <div className="row" style={{ alignItems: "center" }}>
          <input
            type="range"
            min={0}
            max={20}
            step={1}
            value={p.hops}
            onChange={(e) => p.setHops(Number(e.target.value))}
            aria-label="Neighbour hops"
            style={{ flex: 1 }}
          />
          <input
            type="number"
            min={0}
            max={20}
            step={1}
            value={p.hops}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (!Number.isFinite(next)) return;
              p.setHops(Math.max(0, Math.min(20, Math.trunc(next))));
            }}
            aria-label="Neighbour hops (exact)"
            className="field"
            style={{ width: 68 }}
          />
        </div>
      </div>
      <label className="check"><input type="checkbox" checked={p.hide} onChange={(e) => p.setHide(e.target.checked)} />Hide everything else</label>
      {!p.hasNode && <p className="hint">Select a node to focus its neighbourhood.</p>}
      <h3 className="sub">Selection</h3>
      <div className="row wrap">
        <button className="btn" disabled={!p.selCount} onClick={p.onNeighbours}>Select neighbours</button>
        <button className="btn" onClick={p.onInvert}>Invert</button>
        <button className="btn" disabled={!p.selCount} onClick={p.onClear}>Clear</button>
        <button className="btn" disabled={!p.selCount} onClick={p.onKeep}>Keep only</button>
        <button className="btn danger" disabled={!p.selCount} onClick={p.onDelete}>Delete selected…</button>
      </div>
      <p className="hint">{p.selCount} selected</p>
    </>
  );
}
