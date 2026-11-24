---
name: graph-craft-collaboration
description: "Shared human/agent canvas etiquette and workflows: read the user's focused node and selection, answer questions about it, show results, detect user edits, use dirty-board revisions, separate concerns into projects, and keep agent activity transparent."
---

# Graph Craft Collaboration

The canvas is a **common ground**: the human and the agent see the same graph,
selection, view, analysis, and drafts. Use it to ask and answer questions about
what is on screen, and to make agent work visible.

Companion skills: `graph-craft-canvas` (tools),
`graph-craft-code-architecture`, `graph-craft-agent-memory`,
`graph-craft-data-modeling`.

## Read the user's focus first

When the user says “this”, “that node”, “what is this?", "why is it here?":

1. `get_canvas_state` — board, project, selection, view, rev, dirty.
2. `get_focus` — selection + focused node props/degree/neighbours/groups +
   analysis/view/perspective. This is the one-call common-ground read.
3. `get_selection` — selected ids.
4. `get_node({id})` — props, category, degree, neighbours, groups.
5. `get_viewport` — visible ids/camera.
6. `get_analysis` — current algorithm/overlay/result groups.
7. `get_view_state` — layout, filters, styles, perspective, notes.

If nothing is selected, ask the user to select/focus a node; don't guess. The
focused node is usually the selected node; `focus`/`select` set the shared
selection.

## Answer questions about a node

- Explain category, props, degree, neighbours, group membership, and analysis
  scores (PageRank/community/path) if present.
- Link to the source/perspective if the graph has provenance.
- Show it: `open_inspector({id})`, `set_panel({panel:"analyze"})`,
  `fit({ids:[id]})`, `set_status({message:"..."})`.
- Don't dump the whole graph; answer from the focused node and its context.
- If the answer requires data not loaded, `get_node` can read from the DB;
  `add_to_scene`/`expand` can show neighbours.

## Isolate a selection or group

- Human: select nodes (select tool or group **Select**), then **Keep only
  selected (clear the rest)** in the node/background context menu, **Keep only**
  in the Focus panel, or **Only** on a group row.
- Agent: `keep_only()` keeps the current selection and clears the rest;
  `keep_only({ids:[...]})` keeps an explicit set. `remove_from_scene` drops
  named ids instead. This changes the scene, not the database.
- Permanent bulk delete: Focus → **Delete selected…** (or the context menu),
  or MCP `delete_nodes({ids, confirm:true})` / `delete_edges({edges,
  confirm:true})`. This deletes database data and cannot be undone.

## Answer questions about a whole graph

Each project is an isolated graph, and the canvas MCP reads the **open**
project. For a graph-level question:

1. `list_projects` → identify the project; ask if it is ambiguous.
2. `get_project({id})` for counts without switching.
3. `open_project({id})` when you need schema/scene/analysis (announce it —
   it switches the shared canvas). Then `get_canvas_state`, `get_schema`,
   `get_project`, `get_scene` (small/paginated), `get_analysis`,
   `list_perspectives`.
4. Use `run_search`/`get_focus`/`get_node` for specific entities; use the
   database MCP `read_cypher` for aggregates/paths when configured.
5. State the project label/id in the answer. Never mix graphs or compare two
   projects from one scene read. Collect per-project summaries to compare.

See [`references/focus-and-questions.md`](references/focus-and-questions.md).

## Detect user edits

Users can edit nodes/edges/props/groups/layout/analysis while you work.

- Use `base_rev` from `get_canvas_state` on mutating calls.
- On `dirty_board`, re-base on the returned `patch`; don't overwrite.
- Re-read before acting: `get_scene`, `get_node`, `get_drafts`,
  `get_history`, `get_analysis`.
- `get_drafts` shows unsynced user edits; `dirty` in `get_canvas_state` is the
  save-pill count.
- If a user edit conflicts with your plan, ask; record a decision if useful.
- Never re-import/overwrite user edits without consent.

## Project separation

One graph per concern. Create a new project when storing a new dataset,
repository, memory scope, or topic:

- `Architecture — <repo>`
- `Memory — <user|team|project>`
- `Dataset — <name>`
- `Model — <name>`
- `Scratch — <topic>`

Use `create_project` (desktop asks the human for a folder) or an existing
project. Save perspectives as checkpoints. Don't mix architecture, memory,
and datasets in one graph.

## Transparency

- `set_status` before/after meaningful work; `navigate` to show the board.
- `open_inspector`/`open_edge` to show the exact node/edge you mean.
- `save_perspective` for checkpoints; `export_png`/`export_svg` to share.
- Record agent work as `Agent`/`Task`/`Decision` nodes in the architecture or
  memory graph; link with `GENERATED_BY`/`RELATED_TO`.
- Don't hide destructive actions; confirm with exact labels.

## Etiquette

- Camera/selection changes are safe; mutating data is not. Announce big
  relayouts, imports, syncs, or deletes.
- Don't fight the user's selection; ask before replacing it for a big action.
- Respect read-only observers (`--scope read`); one editor is the default.
- Use limits/pagination; don't flood the canvas or the transcript.
- Never put secrets/PII in the graph or in status messages.

## References

- [`references/focus-and-questions.md`](references/focus-and-questions.md) — focus/selection recipes and answer patterns.
- [`references/edit-detection.md`](references/edit-detection.md) — revisions, drafts, history, conflict handling.
- [`references/project-conventions.md`](references/project-conventions.md) — naming, one-graph-per-concern, checkpoints.
