import { useRef, useState } from "react";
import { NodeIcon } from "../panels/NodeIcon";

/**
 * Floating pill legend: a key for what is IN THE CANVAS (plus hidden types as
 * the unhide UI). Click a pill to hide/show it; double-click a category to
 * select it; the palette icon picks the color, the glyph (or shapes icon)
 * picks the icon, the label picks caption + image.
 */
export function LegendCard(p: {
  types: { t: string; n: number; color: string; hidden: boolean; icon: string }[];
  rels: { pred: string; n: number; color: string; title: string; hidden: boolean }[];
  onPickType: (t: string) => void;
  onSelectType: (t: string) => void;
  onPickRel: (pred: string) => void;
  onTypeColor: (t: string, c: string) => void;
  onRelColor: (pred: string, c: string) => void;
  onStyleIcon: (t: string) => void;
  onStyleLabels: (t: string) => void;
}) {
  // Section filter: the legend can show both keys, nodes only, or rels only.
  const [view, setView] = useState<"all" | "nodes" | "rels">("all");
  // single click toggles, double-click selects: hold the single action briefly
  const timer = useRef<number | null>(null);
  const single = (fn: () => void) => {
    if (timer.current) return; // second click: the double-click handler takes it
    timer.current = window.setTimeout(() => {
      timer.current = null;
      fn();
    }, 220);
  };
  const dbl = (fn: () => void) => (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    fn();
  };
  const swallowDbl = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <aside className="side-legend" aria-label="Legend">
      <div className="lg-filter" role="group" aria-label="Legend sections">
        {(["all", "nodes", "rels"] as const).map((m) => (
          <button
            key={m}
            type="button"
            className={view === m ? "on" : undefined}
            aria-pressed={view === m}
            onClick={() => setView(m)}
            title={m === "rels" ? "Relationships only" : m === "nodes" ? "Nodes only" : "Nodes and relationships"}
          >
            {m === "all" ? "All" : m === "nodes" ? "Nodes" : "Rels"}
          </button>
        ))}
      </div>
      {view !== "rels" && (
      <section className="lg-sec" aria-labelledby="lg-nodes-head">
        <div className="lg-head" id="lg-nodes-head">
          <span>Nodes</span>
          <span className="lg-total">{p.types.length}</span>
        </div>
        {p.types.map(({ t, n, color, hidden, icon }) => (
          <div
            key={t}
            className={`lg-pill${hidden ? " off" : ""}`}
            style={{ "--pill": color } as React.CSSProperties}
            role="button"
            tabIndex={0}
            aria-pressed={!hidden}
            title={hidden ? `Show ${t}` : `Hide ${t} (double-click to select)`}
            onClick={() => single(() => p.onPickType(t))}
            onDoubleClick={dbl(() => p.onSelectType(t))}
            onKeyDown={(e) => {
              // Ignore keys from the nested caption/icon/color controls.
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); p.onPickType(t); }
            }}
          >
            <button
              className="lg-name" title="Pick caption and image"
              onClick={(e) => { e.stopPropagation(); p.onStyleLabels(t); }}
              onDoubleClick={swallowDbl}
              onKeyDown={(e) => { if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); p.onSelectType(t); } }}
            >{t}</button>
            <span className="lg-count">{n}</span>
            <button className="lg-icon" title="Pick icon" aria-label={`Pick icon for ${t}`} onClick={(e) => { e.stopPropagation(); p.onStyleIcon(t); }} onDoubleClick={swallowDbl}>
              <NodeIcon name={icon || "shapes"} size={13} />
            </button>
            <label className="lg-icon lg-pick" title={`Colour for ${t}`} onClick={(e) => e.stopPropagation()} onDoubleClick={swallowDbl}>
              <NodeIcon name="palette" size={13} />
              <input
                type="color"
                className="lg-color"
                aria-label={`Colour for ${t}`}
                value={color}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => p.onTypeColor(t, e.target.value)}
              />
            </label>
          </div>
        ))}
        {!p.types.length && <span className="lg-empty">No schema yet.</span>}
      </section>
      )}
      {view !== "nodes" && (
      <section className="lg-sec" aria-labelledby="lg-rels-head">
        <div className="lg-head" id="lg-rels-head">
          <span>Relationships</span>
          <span className="lg-total">{p.rels.length}</span>
        </div>
        {p.rels.map(({ pred, n, color, title, hidden }) => (
          <div
            key={pred}
            className={`lg-pill${hidden ? " off" : ""}`}
            style={{ "--pill": color } as React.CSSProperties}
            role="button"
            tabIndex={0}
            aria-pressed={!hidden}
            title={hidden ? `Show ${pred}` : `Hide ${pred}`}
            onClick={() => p.onPickRel(pred)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); p.onPickRel(pred); } }}
          >
            <span className="lg-name static" title={title || pred}>{pred}</span>
            <span className="lg-count">{n}</span>
            <label className="lg-icon lg-pick" title={`Colour for ${pred}`} onClick={(e) => e.stopPropagation()}>
              <NodeIcon name="palette" size={13} />
              <input
                type="color"
                className="lg-color"
                aria-label={`Colour for ${pred}`}
                value={color}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => p.onRelColor(pred, e.target.value)}
              />
            </label>
          </div>
        ))}
        {!p.rels.length && <span className="lg-empty">None in the canvas.</span>}
      </section>
      )}
    </aside>
  );
}
