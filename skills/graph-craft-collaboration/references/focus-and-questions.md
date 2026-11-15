# Focus and questions

## Reading the focus

```
get_canvas_state
get_focus
get_selection
# if selection is empty:
get_viewport
# ask: "Select or focus the node you mean"
get_node({id:selectedId})
get_analysis
get_view_state
```

The focused node is normally the selected node. `focus({id})` and
`select({ids:[id]})` update the shared selection; `open_inspector({id})` shows
the detail card.

## Answer patterns

- **“What is this?”** category, label, key props, degree, group membership.
- **“Why is it connected?”** neighbours, relationship types, edge facets,
  path/ego analysis if present.
- **“How important is it?”** degree/betweenness/PageRank/community scores from
  `get_analysis`; highlight with `select`/`focus`/`open_inspector`.
- **“What changed?”** `get_history`, `get_drafts`, `get_canvas_state` rev/dirty.
- **“Show me”** `fit({ids})`, `focus`, `set_panel("analyze")`,
  `open_inspector`, `export_png`/`export_svg`.

## Showing the answer

- `open_inspector({id})` — exact node props.
- `open_edge({source,target,pred})` — exact relationship.
- `select({ids})` / `focus({id})` / `fit({ids})` — draw attention.
- `set_status({message})` — one-line answer on the canvas.
- `save_perspective({name})` — preserve the view for later.

## If the node is not on the canvas

`get_node({id})` can read from the database; `add_to_scene({ids:[id]})` shows
it; `fit({ids:[id]})` centers it. Don't fabricate node ids; list/search first.

## If nothing is selected

Ask the user to click/select a node, or use `run_search` to bring a known node
onto the canvas and select it. Do not guess which node they mean.

## Whole-graph questions (one project at a time)

Each project is an isolated graph. The canvas MCP answers from the **open**
project; it cannot read another project's schema/scene/analysis without
switching. Use this sequence:

1. `list_projects` — identify the graph by label/id. If the user says “the
   graph” and more than one exists, ask which one.
2. `get_project({id})` — ref, current flag, DB node/relationship counts. This
   is safe without switching.
3. If you need schema/scene/analysis, `open_project({id})` (announce it: this
   switches the shared canvas for the human too). Then:
   - `get_canvas_state` — project, scene size, rev, analysis summary.
   - `get_schema` — labels/types, properties, relationships, fields.
   - `get_project` — DB counts vs scene counts.
   - `get_scene({limit, offset})` — small inventory; omit props/positions
     unless needed.
   - `get_analysis` — current algorithm state/results.
   - `list_perspectives` / `open_perspective` — restore a saved view.
4. For a specific entity: `run_search` (small limit) → `get_focus` /
   `get_node`. For aggregates, paths, or data not in the scene, use the
   **database MCP** `read_cypher` if configured (with `LIMIT`/aggregates).
5. Answer with the project label/id and the scope you read. Show the result
   with `select`/`focus`/`fit`/`open_inspector`/`set_status`; save a
   perspective if the view is useful.

Rules:

- **Never mix graphs.** State which project an answer belongs to. Do not
  compare two projects from one scene read.
- **To compare graphs:** collect a small summary per project (counts, schema
  labels, key findings), then compare. Switch only with the human's consent
  if it would disrupt their view.
- **Scene ≠ database:** `get_scene` is the current view; `get_project` is DB
  counts. If data seems missing, check scene membership/filters/pagination
  before saying it does not exist.
- **Large graphs:** counts, aggregates, focused reads, and analysis summaries;
  never dump the whole DB into context.
- **Read scope:** `--scope read` agents can answer but not edit. Destructive
  actions still require exact confirmations.
- **After switching:** selection may be empty; use a perspective or
  `run_search` rather than assuming the previous scene.
