import type { HelpInfo, SchemaView } from "../store";

function shortcuts(h: HelpInfo): [string, string][] {
  return [
    ["1–9", "Toggle dock panels (layout … schema)"],
    ["/", "Focus search"],
    ["V / S / C / N", "Pointer / select / connect / add tools"],
    ["0", "Fit"],
    ["F", "Fit to selection"],
    ["+ / −", "Zoom in / out"],

    ["T / ⇧T", "Theme / accent"],
    ["Ctrl+I", "Inspect"],
    ["Ctrl+E", "Expand"],
    ["Ctrl+Shift+R", "Select related"],
    ["Ctrl+A", "Select all"],
    ["Ctrl+Alt+A", "Invert selection"],
    ["Ctrl+F", "Fit to selection"],
    ["Ctrl+H", "Dismiss"],
    ["Ctrl+Shift+H", "Dismiss others"],
    ["Ctrl+Shift+S", "Dismiss single nodes"],
    ["Ctrl+⌫", "Clear scene"],
    ["Ctrl+S", `Sync new nodes and edges to ${h.dbName}`],
    ["Ctrl+Z / Y", "Undo / Redo"],
  ];
}

export function HelpPanel(p: { v: SchemaView | null; help: HelpInfo }) {
  return (
    <>
      <h3 className="sub">Search without queries</h3>
      <p className="hint">Build a pattern step by step: pick a category or <b>(any)</b>, then a relationship (or <b>(any)</b>), then the next node. Only steps that exist in your graph are offered. Press <b>▶</b> when the pattern ends on a node. Or just type:</p>
      <p className="result">
        {(p.v?.edges.slice(0, 3) ?? []).map((e) => `${e.src} ${e.pred.replace(/_/g, " ")} ${e.dst}`).join(" · ")}
        {(p.v?.edges.length ?? 0) > 0 && " · "}
        {p.v?.types[0] ?? "Category"} &lt;text&gt; filters by text · "exact phrase" forces a text term
      </p>
      <p className="hint"><b>Tab</b> adds the highlighted step · <b>⌫</b> removes the last chip · <b>Ctrl+Enter</b> runs · <b>/</b> focuses search.</p>
      <h3 className="sub">Scene</h3>
      <p className="hint">Click selects (Shift toggles) · double-click inspects · right-click opens the context menu (expand along a relationship, shortest path, dismiss…) · Ctrl+click picks path ends for Analyze · <b>S</b> switches to the select tool for box/lasso selection.</p>
      <p className="hint">The dock at the bottom is the control centre: layouts, focus, algorithms, the timeline, groups, scenes, settings, help and schema — every button toggles its panel and has a keyboard shortcut. The last two buttons cycle the theme and accent. The legend pills on the right toggle visibility (click), select (double-click), and restyle (dot, glyph, label).</p>
      <p className="hint">The add (<b>N</b>) and connect (<b>C</b>) tools place nodes and draw relationships; unsynced work waits in the save pill until you sync it to {p.help.dbName}. The schema panel enables search indexes where they are missing.</p>
      <p className="hint">Double-click a node to edit its properties, double-click a relationship to edit its facets; right-click either to delete it from the graph (with confirmation).</p>
      <p className="hint">New categories and properties are created on sync after a schema review step — then they appear in search, the legend and the timeline. Spatial data is two float properties (<code>lat</code> + <code>lng</code>) or a GeoJSON <code>{"{"}"type":"Point","coordinates":[lng,lat]{"}"}</code> object; dates are ISO strings (<code>2024-05-12</code> or full datetimes) on nodes, relationships and facets alike.</p>
      <h3 className="sub">Shortcuts</h3>
      <div className="stack">
        {shortcuts(p.help).map(([k, d]) => (
          <div key={k} className="row"><code>{k}</code><span className="hint">{d}</span></div>
        ))}
      </div>
      <h3 className="sub">Deep links</h3>
      <p className="hint"><code>?search=Person acted in Movie&amp;run=true</code>, <code>?ids={p.help.idSample}</code>, <code>?scene=Name</code></p>
    </>
  );
}
