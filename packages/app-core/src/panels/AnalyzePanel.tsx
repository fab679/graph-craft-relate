import { useState } from "react";
import type { GroupInput } from "@graph-craft/canvas";
import { Icon } from "../icons";
import { HEAT_GRADIENT } from "../lib/algorithms";
import type { DegreeMode } from "../lib/graphology";
import { ComboBox } from "./ComboBox";
import { ColorDot } from "./Dot";

export type Algo = "path" | "wave" | "ego" | "components" | "communities" | "pagerank" | "betweenness" | "degree" | "closeness" | "eigenvector" | "cycles" | "hits" | "kcore" | "bridges" | "radius";
export type PathMode = "shortest" | "all" | "k";

/** every tunable the panel exposes; runners read what their algorithm needs */
export interface AlgoOpts {
  directed: boolean;
  weightProp: string;
  /** shortest path: weigh by a relationship property, or by real-world distance */
  weightMode: "property" | "distance";
  /** radius search: kilometres from the center */
  radiusKm: number;
  /** radius search: node kinds to keep (empty = all) */
  radiusKinds: string[];
  /** wave/ego ripple depth (0 = unlimited/all reachable for ego uses wave maxDepth) */
  maxDepth: number;
  /** path search hop limit (0 = unlimited) */
  pathMaxHops: number;
  /** exclude currently selected nodes from path search (except ends) */
  avoidSelection: boolean;
  /** pagerank damping */
  damping: number;
  normBetw: boolean;
  wassermanFaust: boolean;
  /** eigenvector iterations */
  eigIters: number;
  normHits: boolean;
  /** louvain resolution */
  resolution: number;
  degMode: DegreeMode;
}
export const DEFAULT_ALGO_OPTS: AlgoOpts = {
  directed: false,
  weightProp: "",
  weightMode: "property",
  radiusKm: 2,
  radiusKinds: [],
  maxDepth: 0,
  pathMaxHops: 0,
  avoidSelection: false,
  damping: 0.85,
  normBetw: false,
  wassermanFaust: false,
  eigIters: 100,
  normHits: true,
  resolution: 1,
  degMode: "total",
};

export const ALGOS: { id: Algo; label: string; note: string; about: string }[] = [
  { id: "path", label: "Paths between two nodes", note: "Shortest, all shortest or the k best routes.", about: "Finds routes between the From and To nodes. Shortest counts hops — or cost when Weight by is set; All shortest shows every tied route; k best uses Yen's algorithm. Alternate routes get their own colors and comets fly the primary one." },
  { id: "wave", label: "Expand from selection", note: "A ripple that reaches nodes hop by hop.", about: "Ripples outward from the selected node, one hop at a time, following (or ignoring) arrow direction. The result tells you how many nodes are reached and how deep the ripple goes; anything dimmed is out of reach." },
  { id: "ego", label: "Ego network", note: "Neighborhood around a selected node.", about: "Extracts the k-hop neighborhood around the selected node and highlights it as a focused subgraph. Use max depth to control how far the neighborhood extends." },
  { id: "components", label: "Connected components", note: "Colour nodes that can reach each other.", about: "Groups nodes that connect to each other at all, ignoring arrow direction. Each island gets its own color — different colors mean no path exists between them." },
  { id: "communities", label: "Communities (Louvain)", note: "Densely linked groups, with a modularity score.", about: "Louvain detection finds densely linked groups inside one connected graph. Modularity (0–1) scores the split — higher means cleaner groups. The run is seeded, so repeats give the same answer." },
  { id: "pagerank", label: "PageRank", note: "Importance from incoming links.", about: "Importance flows along incoming links: a node scores higher when important nodes point at it. Heat color and node size encode the score; the top 3 are listed below." },
  { id: "betweenness", label: "Betweenness", note: "Nodes that sit on many shortest paths.", about: "Flags the bridges: nodes that lie on many shortest paths between other pairs. A high score often means removing that node would split the graph." },
  { id: "degree", label: "Degree", note: "Number of connections.", about: "Raw connection count per node — the quickest hub finder. A self-relationship counts twice, as in standard graph theory." },
  { id: "closeness", label: "Closeness", note: "Average distance to every other node.", about: "How short a node's reach is to everywhere else: high closeness means few hops to all nodes. Nodes cut off from the rest score 0." },
  { id: "eigenvector", label: "Eigenvector", note: "Links from well-linked nodes.", about: "Like degree, but links from well-linked neighbors count more than links from loners. Finds nodes embedded in influential neighborhoods." },
  { id: "cycles", label: "Cycle detection", note: "Nodes on directed cycles.", about: "Finds directed cycles: groups of nodes that can all reach each other by following arrows (plus self-relationships). Each cycle gets its own color; anything uncolored sits on no cycle." },
  { id: "hits", label: "HITS hubs + authorities", note: "Linkers and references.", about: "HITS splits influence in two: authorities are pointed at by good hubs, hubs point at good authorities. Heat color shows authority, node size shows hub score." },
  { id: "kcore", label: "k-core decomposition", note: "Layers by coreness.", about: "Computes the core number of each node: the highest k such that the node belongs to a subgraph where every node has degree at least k. Higher-core nodes are more embedded in dense structure." },
  { id: "bridges", label: "Bridges & articulation points", note: "Critical links and cut vertices.", about: "Finds articulation points (removing them disconnects the graph) and bridges (edges whose removal disconnects the graph). Useful for spotting single points of failure and structural bottlenecks." },
  { id: "radius", label: "Radius search", note: "Nodes within X km of a point.", about: "Finds every node within a kilometre radius of the selected node, optionally limited to node kinds. Draws the circle on the Geo layout and lists the members as a group you can save." },
];

const WEIGHTED: Algo[] = ["path", "pagerank", "betweenness", "eigenvector", "hits", "degree"];
const DIRECTED: Algo[] = ["path", "wave", "ego", "pagerank", "betweenness", "degree", "hits"];

export function AnalyzePanel(p: {
  algo: Algo;
  setAlgo: (a: Algo) => void;
  mode: PathMode;
  setMode: (m: PathMode) => void;
  k: number;
  setK: (n: number) => void;
  opts: AlgoOpts;
  setOpts: (patch: Partial<AlgoOpts>) => void;
  weightOptions: string[];
  relTypes: string[];
  pathRel: string[];
  togglePathRel: (t: string) => void;
  hasGeo: boolean;
  nodeTypes: string[];
  selectedLabel: string | null;
  ends: { from?: string; to?: string };
  label: (id: string) => string;
  swap: () => void;
  run: () => void;
  clear: () => void;
  cancel?: () => void;
  running?: boolean;
  progress?: { phase: string; message?: string; percent?: number; elapsedMs?: number } | null;
  info: string;
  heat: boolean;
  canRun: boolean;
  hasResult: boolean;
  saveGroups: string | null;
  onSaveGroups: () => void;
  resultGroups: GroupInput[];
  onSaveGroup: (index: number) => void;
  canAvoidSelection?: boolean;
  explain?: string[];
}) {
  const cur = ALGOS.find((a) => a.id === p.algo)!;
  const [showAbout, setShowAbout] = useState(false);
  const o = p.opts;
  const weightHint =
    p.algo === "path" && o.weightMode === "distance" ? "Shortest route follows real-world distance."
    : p.algo === "path" ? (o.weightProp ? `Cheapest route follows ${o.weightProp}; all-shortest and k-best count hops.` : null)
    : p.algo === "betweenness" ? (o.weightProp ? "Weights count as distances: higher means farther." : null)
    : p.algo === "degree" ? (o.weightProp ? `Strength sums ${o.weightProp}.` : "Counts relationships; pick a weight for strength.")
    : p.algo === "hits" ? (o.weightProp ? `Links weigh ${o.weightProp} × multiplicity.` : "Parallel links count extra; pick a weight to weigh them.")
    : o.weightProp ? `Links weigh ${o.weightProp}.` : null;
  return (
    <>
      <div className="row">
        <div className="grow">
          <ComboBox
            value={p.algo}
            options={ALGOS.map((a) => ({ value: a.id, label: a.label }))}
            onChange={(v) => p.setAlgo(v as Algo)}
            ariaLabel="Algorithm"
          />
        </div>
        <button className="btn" aria-label={`About ${cur.label}`} aria-expanded={showAbout} onClick={() => setShowAbout((s) => !s)}>
          <Icon name="info" size={16} strokeWidth={1.8} />
        </button>
      </div>
      <p className="hint">{cur.note}</p>
      {showAbout && <p className="result" role="note">{cur.about}</p>}

      {p.algo === "path" && (
        <>
          <div className="seg" role="radiogroup" aria-label="Path type">
            {([["shortest", "Shortest"], ["all", "All shortest"], ["k", "k best"]] as const).map(([id, name]) => (
              <button key={id} role="radio" aria-checked={p.mode === id} onClick={() => p.setMode(id)}>{name}</button>
            ))}
          </div>
          {p.mode === "k" && (
            <label className="slider"><span>Routes to find <b>{p.k}</b></span><input type="range" min={2} max={8} value={p.k} onChange={(e) => p.setK(Number(e.target.value))} /></label>
          )}
          <label className="slider"><span>Max hops <b>{o.pathMaxHops === 0 ? "any" : o.pathMaxHops}</b></span><input type="range" min={0} max={12} value={o.pathMaxHops} onChange={(e) => p.setOpts({ pathMaxHops: Number(e.target.value) })} /></label>
          <label className="check"><input type="checkbox" checked={o.avoidSelection} onChange={(e) => p.setOpts({ avoidSelection: e.target.checked })} disabled={!p.canAvoidSelection} />Avoid selected nodes (except ends)</label>
          <div className="ends">
            <div><small>From</small><b>{p.ends.from ? p.label(p.ends.from) : "pick a node"}</b></div>
            <button className="x" aria-label="Swap start and end" onClick={p.swap}>⇄</button>
            <div><small>To</small><b>{p.ends.to ? p.label(p.ends.to) : "pick a node"}</b></div>
          </div>
          <p className="hint">Ctrl+click two nodes on the canvas to set From and To — or right-click a node. Use selection to mark nodes to avoid.</p>
        </>
      )}

      {(p.algo === "wave" || p.algo === "ego") && (
        <label className="slider"><span>Max depth <b>{o.maxDepth === 0 ? (p.algo === "ego" ? "1" : "all") : o.maxDepth}</b></span><input type="range" min={0} max={8} value={o.maxDepth} onChange={(e) => p.setOpts({ maxDepth: Number(e.target.value) })} /></label>
      )}
      {p.algo === "pagerank" && (
        <label className="slider"><span>Damping <b>{o.damping.toFixed(2)}</b></span><input type="range" min={0.5} max={0.95} step={0.05} value={o.damping} onChange={(e) => p.setOpts({ damping: Number(e.target.value) })} /></label>
      )}
      {p.algo === "betweenness" && (
        <label className="check"><input type="checkbox" checked={o.normBetw} onChange={(e) => p.setOpts({ normBetw: e.target.checked })} />Normalize 0–1</label>
      )}
      {p.algo === "closeness" && (
        <label className="check"><input type="checkbox" checked={o.wassermanFaust} onChange={(e) => p.setOpts({ wassermanFaust: e.target.checked })} />Adjust for disconnected parts</label>
      )}
      {p.algo === "eigenvector" && (
        <label className="slider"><span>Max iterations <b>{o.eigIters}</b></span><input type="range" min={10} max={500} step={10} value={o.eigIters} onChange={(e) => p.setOpts({ eigIters: Number(e.target.value) })} /></label>
      )}
      {p.algo === "hits" && (
        <label className="check"><input type="checkbox" checked={o.normHits} onChange={(e) => p.setOpts({ normHits: e.target.checked })} />Normalize scores</label>
      )}
      {p.algo === "communities" && (
        <label className="slider"><span>Resolution <b>{o.resolution.toFixed(1)}</b></span><input type="range" min={0.1} max={2} step={0.1} value={o.resolution} onChange={(e) => p.setOpts({ resolution: Number(e.target.value) })} /></label>
      )}
      {p.algo === "degree" && o.directed && (
        <div className="seg" role="radiogroup" aria-label="Degree direction">
          {([["in", "In"], ["out", "Out"], ["total", "Total"]] as const).map(([id, name]) => (
            <button key={id} role="radio" aria-checked={o.degMode === id} onClick={() => p.setOpts({ degMode: id })}>{name}</button>
          ))}
        </div>
      )}

      {p.algo === "path" && p.hasGeo && (
        <div className="stack"><small>Shortest by</small>
          <div className="seg" role="radiogroup" aria-label="Shortest path weight">
            <button role="radio" aria-checked={o.weightMode !== "distance"} onClick={() => p.setOpts({ weightMode: "property" })}>Relationship weight</button>
            <button role="radio" aria-checked={o.weightMode === "distance"} onClick={() => p.setOpts({ weightMode: "distance" })}>Distance</button>
          </div>
        </div>
      )}
      {WEIGHTED.includes(p.algo) && p.weightOptions.length > 0 && !(p.algo === "path" && o.weightMode === "distance") && (
        <div className="stack"><small>Weight by</small>
          <ComboBox
            value={o.weightProp}
            options={[{ value: "", label: "Hop count" }, ...p.weightOptions.map((x) => ({ value: x, label: x }))]}
            onChange={(v) => p.setOpts({ weightProp: v })}
            ariaLabel="Weight"
          />
        </div>
      )}
      {weightHint && <p className="hint">{weightHint}</p>}
      {p.algo === "radius" && (
        <>
          <div className="stack"><small>Center</small>
            <p className="hint">{p.selectedLabel ? `From ${p.selectedLabel}.` : "Select a node with coordinates."}</p>
          </div>
          <div className="row">
            <div className="grow stack"><small>Kilometres</small>
              <input
                type="number" className="field" aria-label="Radius in kilometres" min={0.1} step={0.5}
                value={o.radiusKm} onChange={(e) => p.setOpts({ radiusKm: Math.max(0, Number(e.target.value) || 0) })}
              />
            </div>
          </div>
          {!!p.nodeTypes.length && (
            <div className="stack"><small>Only these node kinds (none = all)</small>
              <div className="chips">
                {p.nodeTypes.map((t) => (
                  <button
                    key={t} className="chip" aria-pressed={o.radiusKinds.includes(t)}
                    onClick={() => p.setOpts({ radiusKinds: o.radiusKinds.includes(t) ? o.radiusKinds.filter((x) => x !== t) : [...o.radiusKinds, t] })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="hint">The circle draws on the Geo layout.</p>
        </>
      )}
      {DIRECTED.includes(p.algo) && (
        <label className="check"><input type="checkbox" checked={o.directed} onChange={(e) => p.setOpts({ directed: e.target.checked })} />Follow arrow direction</label>
      )}
      <div className="row">
        <button className="btn primary" disabled={!p.canRun || !!p.running} onClick={p.run}>{p.running ? "Running…" : "Run"}</button>
        {p.running && p.cancel ? <button className="btn" onClick={p.cancel}>Cancel</button> : <button className="btn" disabled={!p.hasResult} onClick={p.clear}>Clear</button>}
      </div>
      {p.running && (
        <p className="hint" role="status">
          {p.progress?.message || "Running analysis…"} {typeof p.progress?.percent === "number" ? `(${p.progress.percent}%)` : ""}{typeof p.progress?.elapsedMs === "number" ? ` · ${Math.round(p.progress.elapsedMs / 100) / 10}s` : ""}
        </p>
      )}
      {!!p.resultGroups.length && (
        <div className="stack">
          {p.resultGroups.map((g, i) => (
            <div className="layer" key={g.id}>
              <ColorDot color={g.color} />
              <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={g.description || g.name}>
                {g.name}
              </span>
              <span className="count">{g.nodeIds.length}</span>
              <button type="button" className="btn sm" onClick={() => p.onSaveGroup(i)}>
                Save
              </button>
            </div>
          ))}
        </div>
      )}
      {p.saveGroups && (
        <div className="row">
          <button className="btn" onClick={p.onSaveGroups}>{p.saveGroups}</button>
        </div>
      )}
      {p.heat && <div className="heatbar" style={{ background: HEAT_GRADIENT }} role="img" aria-label="Low to high score" />}
      {p.info && <p className="result" role="status">{p.info}</p>}
      {!p.running && p.explain && p.explain.length > 0 && (
        <details className="hint"><summary>Explain / limitations</summary><ul style={{ margin: "6px 0 0 16px", padding: 0 }}>{p.explain.map((x, i) => <li key={i}>{x}</li>)}</ul></details>
      )}
      {p.algo === "path" && p.relTypes.length > 0 && (
        <>
          <h3 className="sub">Only follow these relationships</h3>
          <div className="chips">
            {p.relTypes.map((t) => (
              <button key={t || "none"} className="chip" aria-pressed={p.pathRel.length === 0 || p.pathRel.includes(t)} onClick={() => p.togglePathRel(t)}>{t || "(untyped)"}</button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
