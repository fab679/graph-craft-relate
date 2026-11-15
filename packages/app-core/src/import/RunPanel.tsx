/** Run phase: live progress, quarantine, completion. */
import type { PreviewCounts } from "./types";

export interface RunState {
  phase: "running" | "paused" | "done" | "error" | "cancelled";
  nodes: number;
  edges: number;
  skipped: number;
  quarantined: { batch: string; error: string }[];
  error?: string;
  startedAt: number;
}

export function RunPanel(p: {
  run: RunState;
  counts: PreviewCounts | null;
  rerunDuplicates: boolean;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onOpenScene: () => void;
  onMergeScene: () => void;
  onClose: () => void;
}) {
  const { run } = p;
  const totalNodes = p.counts?.entities.reduce((a, e) => a + e.count, 0) ?? 0;
  const totalEdges = p.counts?.rels.reduce((a, r) => a + r.count, 0) ?? 0;
  const total = totalNodes + totalEdges;
  const done = run.nodes + run.edges;
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const secs = Math.max(1, Math.round((Date.now() - run.startedAt) / 1000));
  const rate = Math.round(done / secs);

  return (
    <div className="stack">
      <div className="row">
        <span className="pick-name grow">
          {run.phase === "running" ? "Importing…" : run.phase === "paused" ? "Paused" : run.phase === "done" ? "Import complete" : run.phase === "cancelled" ? "Cancelled" : "Import failed"}
        </span>
        <span className="count">{pct}%</span>
      </div>
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="hint tabular">
        {run.nodes.toLocaleString()} nodes · {run.edges.toLocaleString()} edges · {rate.toLocaleString()}/s
        {run.skipped > 0 && <> · {run.skipped.toLocaleString()} rows skipped (empty key)</>}
      </p>
      {p.rerunDuplicates && run.phase !== "done" && (
        <p className="hint">Re-running duplicates relationships on this backend — entities merge on keys, edges do not. A cancelled run is safe to resume: entities deduplicate, already-written edges will duplicate.</p>
      )}
      {!!run.quarantined.length && (
        <div className="stack">
          <h4 className="sub">Quarantined batches ({run.quarantined.length})</h4>
          {run.quarantined.slice(0, 5).map((q, i) => (
            <p key={i} className="hint">{q.batch}: {q.error}</p>
          ))}
        </div>
      )}
      {run.error && <p className="hint" style={{ color: "var(--danger)" }}>{run.error}</p>}
      <div className="row">
        {run.phase === "running" && <><button className="btn" onClick={p.onPause}>Pause</button><button className="btn" onClick={p.onCancel}>Cancel</button></>}
        {run.phase === "paused" && <><button className="btn primary" onClick={p.onResume}>Resume</button><button className="btn" onClick={p.onCancel}>Cancel</button></>}
        {run.phase === "done" && <><button className="btn primary" onClick={p.onOpenScene}>Open as scene</button><button className="btn" onClick={p.onMergeScene}>Merge into scene</button><button className="btn" onClick={p.onClose}>Close</button></>}
        {(run.phase === "error" || run.phase === "cancelled") && <button className="btn" onClick={p.onClose}>Close</button>}
      </div>
    </div>
  );
}
