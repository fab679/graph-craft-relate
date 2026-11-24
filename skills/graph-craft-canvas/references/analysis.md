# Analysis and algorithm state

The app runs graph algorithms over the **visible graph** (the scene, after
filters/hidden types/groups). Results are visual overlays plus structured
state; the agent can read and replay them.

## Discover

`get_algorithm_catalog` returns:

```json
{
  "algorithms": [{"id":"pagerank","label":"PageRank","note":"..."}, ...],
  "defaults": {"directed":false,"weightProp":"","pathMode":"shortest","pathK":3,...}
}
```

Kinds: `path`, `wave`, `ego`, `components`, `communities`, `pagerank`,
`betweenness`, `degree`, `closeness`, `eigenvector`, `cycles`, `hits`,
`kcore`, `bridges`, `radius`.

## Run

`run_algorithm({kind, params?, from?, to?})`

Common params:

| Param | Meaning |
|---|---|
| `directed` | Treat relationships as directed. |
| `weightProp` | Relationship property used as weight. |
| `weightMode` | `property` or `distance` (distance needs coordinates). |
| `pathMaxHops` | Max hops for path search. |
| `avoidSelection` | Avoid the current selection as intermediate nodes. |
| `damping` | PageRank damping (default 0.85). |
| `resolution` | Community resolution. |
| `normBetw` | Normalise betweenness. |
| `wassermanFaust` | Closeness variant. |
| `eigIters` | Eigenvector iterations. |
| `normHits` | Normalise HITS. |
| `degMode` | Degree mode (`total`, `in`, `out`). |
| `radiusKm`, `radiusKinds` | Radius search (needs coordinates). |

Path runs can take `from`/`to` directly, or use
`set_analysis_ends({from,to,run:true})`. Path modes: `shortest`, `all`,
`k` (with `pathK`).

`run_algorithm` returns the settled analysis state (same shape as
`get_analysis`). The app runs the computation in a worker; very large graphs
can exceed the MCP ~12s timeout while the app keeps running. In that case poll
`get_analysis` until `running` is false.

## Read state

`get_analysis` returns:

```json
{
  "kind": "pagerank",
  "running": false,
  "progress": null,
  "info": "Highest: ...",
  "resultKind": "pagerank",
  "params": {"directed":false, "...": "..."},
  "ends": {"from": "...", "to": "..."},
  "overlay": {"nodeColors": {"id":"#..."}, "nodeScale": {"id":1.1}, "paths": [...]},
  "groups": [{"id":"algo-...","name":"...","nodeIds":[...],"color":"#..."}],
  "nodeStyles": {"id":{"caption":"0.071"}},
  "last": {"kind":"pagerank","info":"...","at":169...,"stats":{"elapsedMs":21},"limitations":[],"hasResult":true}
}
```

- `overlay` can be large (one color/scale per node). Prefer `info`, `last`,
  and `groups` when you do not need the full map.
- `groups` are algorithm result groups (e.g. communities). They are not user
  groups until you save them.
- `nodeStyles` are the top-score captions drawn on nodes.
- `last` is the persisted summary/result snapshot used by perspectives.

## Save result groups

`save_analysis_groups()` converts the current result groups into user groups
and clears the overlay. It returns `{saved:N}`. Use `get_groups` to see them,
then `delete_group` to remove test groups.

## Cancel / clear

- `cancel_analysis()` stops a running worker.
- `clear_analysis()` removes the overlay, result groups, score captions, and
  `lastAnalysis`. It does not remove user groups.

## Persist with perspectives

`save_perspective({name})` stores the current analysis (kind, params, info,
stats, limitations, and a result snapshot when available) with the scene.
`open_perspective({name})` restores it: if a result snapshot exists it is
replayed statically; otherwise the app re-runs the analysis when the scene is
ready. Path analyses need their ends to be visible to re-run.

## Visual interpretation

- PageRank/degree/betweenness/closeness/eigenvector/HITS paint a heat overlay
  (color) and scale nodes by score; the top five get score captions.
- Communities/cycles/components paint group colors and produce result groups.
- Path paints path edges/nodes and reports hops/cost.
- Wave paints hop levels from the selection.
- Radius paints a geo circle and a result group (needs coordinates).
- `legendHeat` indicates the heat legend is active in the Analyze panel.

## Limitations

- Results depend on the currently visible/loaded data, filters, hidden types,
  groups, and time filter.
- Some algorithms fall back to the main thread; progress may report
  start/end but not mid-run percent.
- K/all path enumeration for weighted multi-path cases is not fully
  equivalent to constrained unweighted modes.
- Distance weighting requires coordinates on both ends.
- The canvas is capped at 10,000 nodes; larger graphs need a narrower scene or
  the database MCP.
