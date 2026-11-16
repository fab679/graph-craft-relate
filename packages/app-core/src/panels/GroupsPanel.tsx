import { Icon } from "../icons";
import type { GroupInput } from "@graph-craft/canvas";

/** Per-group visibility: full bubble → bubble off (nodes stay) → fully hidden. */
export type GroupVis = "shown" | "bubbleOff" | "hidden";

export function GroupsPanel(p: {
  groups: GroupInput[];
  collapsed: Record<string, unknown>;
  /** group id -> visibility (absent = shown) */
  vis: Record<string, GroupVis>;
  selCount: number;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onRecolor: (id: string, c: string) => void;
  onDescribe: (id: string, description: string) => void;
  onCycleVis: (id: string) => void;
  onDelete: (id: string) => void;
  onSelect: (g: GroupInput) => void;
  onOnly: (g: GroupInput) => void;
  onToggle: (g: GroupInput) => void;
}) {
  const hiddenCount = p.groups.filter((g) => p.vis[g.id] === "hidden").length;
  const bubbleOffCount = p.groups.filter((g) => p.vis[g.id] === "bubbleOff").length;
  return (
    <>
      <button className="btn primary" disabled={!p.selCount} onClick={p.onCreate}>Group {p.selCount || ""} selected node{p.selCount === 1 ? "" : "s"}</button>
      {!p.selCount && <p className="hint">Use the select tool to pick a few nodes, then group them with a coloured bubble.</p>}
      {p.groups.map((g) => {
        const isCollapsed = g.id in p.collapsed;
        const vis = p.vis[g.id] ?? "shown";
        const eye =
          vis === "shown"
            ? { icon: "eye", label: `Hide the ${g.name} bubble (nodes stay)` }
            : vis === "bubbleOff"
              ? { icon: "eyeOff", label: `Hide ${g.name} entirely, nodes included` }
              : { icon: "eyeOff", label: `Show ${g.name} again` };
        return (
          <div key={g.id} className="stack">
            <div className={vis === "hidden" ? "layer off" : "layer"}>
              <input type="color" className="swatch" aria-label="Group colour" value={g.color} onChange={(e) => p.onRecolor(g.id, e.target.value)} />
              <input className="field slim grow" aria-label="Group name" value={g.name} onChange={(e) => p.onRename(g.id, e.target.value)} />
              <span className="count">{g.nodeIds.length}</span>
              <button className="x" aria-label={eye.label} title={eye.label} onClick={() => p.onCycleVis(g.id)}>
                <Icon name={eye.icon} size={15} strokeWidth={1.8} />
              </button>
              <button className="btn sm" onClick={() => p.onSelect(g)}>Select</button>
              <button className="btn sm" onClick={() => p.onOnly(g)}>Only</button>
              <button className="btn sm" onClick={() => p.onToggle(g)}>{isCollapsed ? "Expand" : "Collapse"}</button>
              <button className="x" aria-label="Delete group" onClick={() => p.onDelete(g.id)}><Icon name="close" size={14} strokeWidth={1.8} /></button>
            </div>
            <input
              className="field slim"
              aria-label={`Description for ${g.name}`}
              placeholder="Caption under the bubble…"
              value={g.description ?? ""}
              onChange={(e) => p.onDescribe(g.id, e.target.value)}
            />
          </div>
        );
      })}
      {!!bubbleOffCount && <p className="hint">{bubbleOffCount} bubble{bubbleOffCount === 1 ? " is" : "s are"} off — the nodes stay on the canvas and keep their layouts, paths and algorithms.</p>}
      {!!hiddenCount && <p className="hint">{hiddenCount} hidden group{hiddenCount === 1 ? " is" : "s are"} off the canvas — members skip layouts, paths and algorithms until shown again.</p>}
    </>
  );
}
