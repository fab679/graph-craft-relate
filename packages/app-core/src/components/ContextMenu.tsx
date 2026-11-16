/** Right-click context menu (node / edge / background variants). */
import type { Ctx } from "../app/constants";

export function ContextMenu(p: {
  ctx: Ctx;
  selNodes: string[];
  two: boolean;
  ends: { from?: string; to?: string };
  act: (a: string) => void;
  setCtx: (c: Ctx | null) => void;
  openInspector: (id: string, at: { x: number; y: number }) => void;
  openEdgePanel: (e: { source: string; target: string; pred: string }, at: { x: number; y: number }) => void;
  expand: (ids: string[], only?: { pred: string; back: boolean }) => void;
  setEnd: (which: "from" | "to", id: string) => void;
  deleteNode: (id: string) => void;
  deleteEdge: (source: string, target: string, pred: string) => void;
  onHideRel: (pred: string) => void;
}) {
  const { ctx } = p;
  // Clamp inside the viewport (narrow screens, edge clicks).
  const left = Math.max(8, Math.min(ctx.x, window.innerWidth - 216));
  const top = Math.max(8, Math.min(ctx.y, window.innerHeight - 320));
  return (
    <div className="ctx" style={{ left, top }} onClick={(e) => e.stopPropagation()}>
      {ctx.id ? <>
        <button onClick={() => p.openInspector(ctx.id!, { x: ctx.x, y: ctx.y })}>Inspect</button>
        <button onClick={() => { p.expand(p.selNodes.length ? p.selNodes : [ctx.id!]); p.setCtx(null); }}>Expand</button>
        {p.selNodes.length <= 1 && (ctx.groups ?? []).slice(0, 8).map((g) => <button key={g.label} className="sub" onClick={() => { p.expand([ctx.id!], { pred: g.pred, back: g.back }); p.setCtx(null); }}>Expand {g.label} <em>{g.nodes.length}</em></button>)}
        {p.selNodes.length <= 1 && !ctx.groups && <span className="note">Loading relationships…</span>}
        <button onClick={() => p.act("Select related nodes")}>Select related nodes</button>
        <button disabled={!p.two} onClick={() => p.act("Shortest path")}>Shortest path{p.two ? "" : " (select 2)"}</button>
        <button onClick={() => p.setEnd(!p.ends.from || (p.ends.from && p.ends.to) ? "from" : "to", ctx.id!)}>Set as path {(!p.ends.from || (p.ends.from && p.ends.to)) ? "start" : "end"}</button>
        <button onClick={() => p.act("Dismiss")}>Remove from canvas</button><button onClick={() => p.act("Keep selected only")}>Keep only selected (clear the rest)</button>
        <button onClick={() => { const id = ctx.id!; p.setCtx(null); p.deleteNode(id); }}>Delete permanently…</button>
        {p.selNodes.length > 0 && <button onClick={() => { p.setCtx(null); p.act("Delete selected permanently"); }}>Delete selected permanently…</button>}
      </> : ctx.edge ? <>
        <button onClick={() => p.openEdgePanel(ctx.edge!, { x: ctx.x, y: ctx.y })}>Inspect relationship</button>
        <button onClick={() => { const e = ctx.edge!; p.setCtx(null); p.onHideRel(e.pred); }}>Hide all {ctx.edge!.pred || "relationships"}</button>
        <button onClick={() => { const e = ctx.edge!; p.setCtx(null); p.deleteEdge(e.source, e.target, e.pred); }}>Delete permanently…</button>
      </> : <>
        {p.selNodes.length > 0 && <button onClick={() => p.act("Keep selected only")}>Keep selected only (clear the rest)</button>}
        {p.selNodes.length > 0 && <button onClick={() => p.act("Delete selected permanently")}>Delete selected permanently…</button>}
        {[["Select all", "Select all"], ["Invert selection", "Invert selection"], ["Dismiss single nodes", "Remove single nodes"], ["Fit to selection", "Fit to selection"], ["Undo", "Undo"], ["Redo", "Redo"], ["Refresh Data", "Refresh Data"], ["Clear Scene", "Clear Scene"]].map(([a, label]) => <button key={a} onClick={() => p.act(a)}>{label}</button>)}
      </>}
    </div>
  );
}
