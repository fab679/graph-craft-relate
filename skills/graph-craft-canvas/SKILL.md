---
name: graph-craft-canvas
description: Drive the live Graph Craft Relate canvas and its projects, perspectives, graph data, and analysis through the canvas MCP. Use when a human asks to inspect, search, style, lay out, analyze, edit, or visualize a graph; to build or load sample data; to save/open perspectives; to switch projects or boards; or to show results in the running app.
---

# Graph Craft Canvas

You are operating **one live canvas** shared with a human. Your tool calls run
through the same app handlers the human's clicks use, so the human sees your
work immediately and you can never do something the UI cannot. The graph
database is a separate surface (the Relate database MCP); this skill is the
view/data-workbench plane.

## The mental model

- **One open project at a time.** A project is a graph database plus its
  scoped scenes, drafts, and view preferences.
- **The canvas scene is a selection of nodes** (`ids`) plus a view, styles,
  groups, and analysis. It is not automatically restored when a project is
  reopened — save a **perspective** to restore a view.
- **Reads are cheap; writes are staged.** `create_node`, `update_node`, and
  `create_edge` stage drafts (save-pill changes). `sync_drafts` writes them.
  `delete_node` / `delete_edge` are immediate and require confirmation.
- **The human may be mid-edit.** Mutating calls can carry `base_rev` from
  `get_canvas_state`; if the board changed, the call returns `dirty_board`
  plus the current patch instead of overwriting.
- **The app may be on another board.** Canvas tools work on the canvas board;
  project tools work everywhere; `navigate` moves the human between boards.

## First calls (always)

1. `get_canvas_state` — board, project, selection, view, dirty count, scene
   size, layout, filters, group/perspective counts, analysis summary, `rev`.
2. `list_projects` — ids, labels, kinds, `current` flag. Never invent a
   project id.
3. `get_scene` — visible node/edge inventory. Use `limit`/`offset` and
   `includeProps`/`includePositions` only when needed.
4. `get_schema` — node types, properties, relationship types, fields, caps.
5. `get_analysis` — current algorithm state (kind, running, info, overlay,
   result groups, stats, limitations).

If the board is `projects`, `data`, or `settings`, canvas tools answer
`canvas_not_ready`. Call `navigate` with `canvas` (or `open_project` with a
project id) before driving the canvas.

## Reliable operation (multi-step tasks)

- **State first, then act.** Check `get_scene`/`get_schema`/`get_drafts` before
  seeding; reuse existing types/nodes instead of creating duplicates. A retry
  should be idempotent.
- **Revisions.** Pass `base_rev` when you read state and a human/agent may
  edit; omit it only in a tightly controlled sequence. On `dirty_board`,
  re-base on the returned `patch` and retry.
- **Temp ids.** `create_node` returns `tmp:…`; keep it for edges. After
  `sync_drafts`, use `remap` or re-read — temp ids are invalid and history is
  cleared.
- **Scene ≠ database.** `get_scene` is the current view; `get_project` info is
  DB counts. `add_to_scene`/`remove_from_scene` only change display;
  create/delete change data.
- **Timeouts can mean applied.** Before retrying a create/sync, read
  `get_canvas_state`/`get_drafts`/`get_view_state`. For long analysis, poll
  `get_analysis` instead of re-running.
- **Large graphs / context.** The scene is capped at 10,000 nodes; the database
  can be larger. Never dump the DB into context: use `get_project` counts,
  small `run_search` limits, paginated `get_scene` without props/positions,
  `get_focus`/`get_node`, analysis summaries, and aggregates. See
  `references/agent-reliability.md`.
- **Don't guess signatures.** The host's tool list and
  [`references/tool-reference.md`](references/tool-reference.md) are the
  catalog. Read the schema or the validation message; do not invent bulk
  shapes.

Common call shapes:

```js
set_style({type:"Person", kind:"node", patch:{color:"#ef4444", icon:"person", caption:"name"}})
set_style({type:"KNOWS", kind:"rel", patch:{color:"#64748b"}})
// one type per call; no {node:{…}, relationship:{…}} bulk form

create_node({type:"Person", label:"Ada", props:{name:"Ada"}, x:0, y:0})
create_edge({source:"tmp:…", target:"4:…", pred:"KNOWS"})
sync_drafts({applySchema:true})
delete_node({id:"4:…", confirm:"Ada"})
delete_edge({source:"4:…", target:"4:…", pred:"KNOWS", confirm:true})
```

Full reliability rules, naming conventions, scale limits, and recovery map:
[`references/agent-reliability.md`](references/agent-reliability.md).

## Boards and navigation

| Tool | Purpose |
|---|---|
| `navigate` | Show `canvas`, `projects`, `data`, or `settings` to the human. Works from any board. |
| `get_canvas_state` | The live session snapshot, including which board is showing. |
| `set_panel` | Open/close a dock panel: `layout`, `focus`, `analyze`, `time`, `groups`, `scenes`, `settings`, `help`, `schema`, `agents`, `layers`. |
| `set_status` | Put a short message in the app's status line (max 500 chars). |

## Projects

| Tool | Notes |
|---|---|
| `list_projects` | `current: true` marks the open project. |
| `get_project` | Omit `id` for the open project. Returns ref, `current`, and DB `info` (nodes/rels/bytes). DB counts may differ from the current scene. |
| `open_project` | Registry-validated; switches the app to that project and its canvas. |
| `create_project` | Starts empty. On desktop it asks the human to pick a folder; if they cancel the call reports an error. Expect a human. |
| `rename_project` | Path projects rename the directory; the id changes. Re-list afterwards. |
| `duplicate_project` | Desktop only; clones the store into a new project. |
| `delete_project` | Requires the exact label as `name`. Deleting the open project switches to another project first; the only-project case is refused. |

Project kinds: `path` (folder with `graph/` + `project.json`), `bundle` (`.rl`
file), `opfs` (browser durable store), `endpoint` (shared `relate serve`), and
`memory`. The id is the target string.

## Perspectives (saved scenes)

Perspectives are project-scoped snapshots of scene ids, positions, view,
layout, styles, groups, notes, and analysis.

| Tool | Notes |
|---|---|
| `list_perspectives` | Name, node count, version, view/analysis/group flags. |
| `get_perspective` | Full JSON (ids, pos, view, styles, groups, analysis, notes). |
| `open_perspective` | Restores the scene and view; sets the current perspective name and notes. |
| `save_perspective` | Save the current scene under an explicit name. Use `set_notes` first for provenance. |
| `set_notes` | Scene notes that ride along with the perspective (max 5000 chars). |
| `delete_perspective` | Requires the exact name as `confirm`. |
| `export_perspective` | JSON text for the saved name, or the current scene when omitted. |
| `import_perspective` | Load a perspective object (must have `ids[]`); replaces the scene. |

**Important:** after a project switch/reopen the canvas starts empty. If the
human wants the previous view, `list_perspectives` → `open_perspective`.

## Reading the graph

- `get_scene` — nodes (id, label, cat, degree; opt-in props/positions) and
  edges (source, target, pred; opt-in facets). Default limit 1000, max 10000.
  `truncated` tells you there is more.
- `get_node` — one node with label, caption, category, props, degree,
  neighbours, groups, and whether it is on the canvas.
- `get_viewport` — camera, canvas size, visible node ids.
- `get_positions` — world coordinates for ids (or all scene nodes).
- `get_view_state` — layout, filters, styles, theme, notes, time filter,
  current perspective, group count, analysis summary.
- `get_settings` — theme/accent/panel, target, display name, sync label,
  search limits.
- `set_search_limits` — cap search/pattern results (10–10,000 nodes) and
  neighbours per expand (1–100). The same controls live in Settings and the
  dock Settings panel.
- `get_history` — undo/redo availability and depth.
- `get_drafts` — staged nodes/edges/edits, dirty count, pending schema review.

## Showing things to the human

- **Selection:** `select` (replace), `add_to_selection`,
  `remove_from_selection`, `select_all`, `get_focus` (selection + focused node
  context for "what is this?" questions). Selection updates both the engine
  and the app state (groups/actions see it).
- **Camera:** `focus` (one node), `fit` (ids or all), `set_view`, `zoom`,
  `pan`, `move_node`.
- **Layout:** `apply_layout` — `force`, `atlas`, `circular`, `grid`, `radial`,
  `tree` (top-down), `treeH` (left-right), `concentric`, `cluster`, `geo`,
  `timeline`, `bipartite`.
- **Filters:** `set_view_filters` — `hiddenTypes`, `hiddenRel`, `hops`,
  `hideOthers`, `basemap`.
- **Style:** `set_style({type, kind, patch})` — one type per call. Node
  categories accept `color`, `icon`, `caption`, `imageProp`; relationships
  accept `color` only. `caption` is a property name used as the node label
  (`name`, `title`, `id`, …); `imageProp` is a property holding an image URL
  (`http(s):`, `data:`, `blob:`, `/`). Both are per category, not per node. Icons use the **canvas** catalogue (`person`, `shield`,
  `building`, `pin`, `event`, `bank`, `card`, `key`, `globe`, `home`, `clock`,
  `flag`, `box`, `link`, `search`, `star`, `tag`, `file`, `camera`, `film`,
  `id`, `alert`, `chat`, `plane`, `ship`, `train`, `phone`, `mail`, `server`,
  `database`, `cloud`, `network`, `lock`, `fingerprint`, `radar`, `activity`,
  `settings`, …). Choose literal domain icons: `person` for people,
  `building`/`factory`/`store` for organizations, `film`/`camera`/`video` for
  media, `pin`/`location`/`globe` for places, `bank`/`card`/`dollar` for
  finance, `server`/`database`/`cloud`/`network` for infrastructure. `star` is
  a rating/favorite, not a default for “important”. App-chrome names such as
  `groups`, `eye`, `layers`, `time`, `db` are **not** canvas icons.
- **Groups:** `create_group` (pass `nodeIds`), `update_group`,
  `delete_group` (exact name), `collapse_group`, `expand_group`, `get_groups`.
- **Inspect:** `open_inspector` (node), `open_edge` (relationship),
  `close_inspector`.
- **Search/sample:** `run_search` parses the app query syntax (case-insensitive;
  natural, structural, and term forms) and adds matches to the scene;
  `load_sample` shows a sample (seeds the sample graph when the DB is empty);
  `add_to_scene` / `remove_from_scene` / `keep_only` change scene membership
  only (`keep_only` clears everything else).
- **Exports:** `export_png` (image), `export_svg` (text),
  `export_perspective` (JSON).
- **History:** `undo` / `redo` for scene membership/draft changes.

## Analysis (algorithm state is first-class)

1. `get_algorithm_catalog` — available algorithms, labels, notes, defaults.
2. `run_algorithm` — kinds: `path`, `wave`, `ego`, `components`,
   `communities`, `pagerank`, `betweenness`, `degree`, `closeness`,
   `eigenvector`, `cycles`, `hits`, `kcore`, `bridges`, `radius`. Options:
   `directed`, `weightProp`, `weightMode`, `pathMaxHops`, `avoidSelection`,
   `damping`, `resolution`, `normBetw`, `wassermanFaust`, `eigIters`,
   `normHits`, `degMode`, `radiusKm`, `radiusKinds`.
3. Path runs: pass `from`/`to` to `run_algorithm`, or call
   `set_analysis_ends({from,to,run:true})`.
4. `get_analysis` — `kind`, `running`, `progress`, `info`, `resultKind`,
   `params`, `ends`, `overlay`, result `groups`, `nodeStyles`, and `last`
   (stats, limitations, hasResult). The overlay can be large; read it only
   when needed.
5. `save_analysis_groups` — convert result groups (e.g. communities) into
   user groups and clear the overlay.
6. `cancel_analysis`, `clear_analysis`.
7. `save_perspective` to keep the analysis with a view; `open_perspective`
   restores it (static replay when a result snapshot exists).

Long runs are worker-backed; `run_algorithm` waits for the settled state, but
very large graphs can still hit the ~12s MCP timeout. If that happens, poll
`get_analysis` until `running` is false.

## Data writes: draft-first

1. `bulk_create` — arrays of `nodes` (`key`, `type`, `label`, `props`, `x`, `y`)
   and `edges` (`from`, `to`, `pred`, `facets`). One call stages many drafts,
   resolves endpoints by key/name/id, and dedupes. Use it for CSV/JSON imports.
2. `create_node` — `type`, optional `label`, `props`, `rels` to existing scene
   nodes, optional `x`/`y`. Returns a temp id (`tmp:…`).
3. `update_node` — `set` / `del` props (optional scalar `types`).
4. `create_edge` — `source`, `target`, `pred` (both nodes must be on canvas).
5. `get_drafts` — inspect staged work and `dirtyCount`.
6. `sync_drafts` — writes everything. If schema changes are needed it returns
   `schema_review_required` with the draft; re-call with `applySchema: true`
   only after the human approves. The result includes counts and a `remap`
   from temp ids to real ids.
7. `discard_drafts({confirm:true})` — drop staged work.
8. `delete_node({id, confirm})` — immediate DB delete; `confirm` must equal
   the node's caption or label.
9. `delete_edge({source,target,pred,confirm:true})` — immediate DB delete.

**After sync, temp ids are gone.** Use the `remap` or re-read the scene. Scene
history is cleared by sync.

## Safety and collaboration

- Treat the human's canvas as shared state. Do not fight their selection;
  announce intent with `set_status` before big relayouts, imports, or syncs.
- Use `base_rev` on mutating calls when you read state first. On
  `dirty_board`, re-base on the returned `patch` and retry; never blindly
  overwrite.
- Destructive operations always take explicit confirmation parameters:
  project label, group name, perspective name, node caption/label, or
  `confirm: true` for edges/drafts. Do not call them without the human's
  explicit intent.
- `--scope read` hides all write tools; use it for observers.
- Never open or delete an arbitrary path. Project ids are validated against
  the registry. Never call `delete_project` on a project you did not list.
- Reads default to capped results; use `limit`/`offset` instead of pulling
  everything.
- The system database (users, sessions, tokens, registry) is never exposed
  through this MCP surface.

## Error codes

Errors are JSON `{ "error": code, "message": … }` with extra fields where
useful (`patch` for `dirty_board`, `schema` for `schema_review_required`).

| Code | Meaning / action |
|---|---|
| `dirty_board` | The board changed since `base_rev`; re-base on `patch`. |
| `canvas_not_ready` | The app is on another board; `navigate` to `canvas` or `open_project`. |
| `canvas_unavailable` | A canvas command is not registered (wrong board/build); check the app. |
| `unknown_project` | Not in the registry; `list_projects` first. |
| `unknown_node` / `unknown_group` / `unknown_perspective` | Re-read the scene/groups/perspectives. |
| `confirmation_mismatch` | Pass the exact label/name/caption shown in the message. |
| `confirmation_required` | A destructive tool needs its `confirm` argument. |
| `schema_review_required` | Inspect `schema`, get approval, retry with `applySchema: true`. |
| `timeout` | Long operation; poll `get_analysis` or re-read state. |
| `import_not_open` | `get_import_model`/`propose_import_model` need the import dialog open. |
| `invalid_layout` / `invalid_algorithm` / `invalid_panel` / `invalid_theme` / `invalid_accent` | Use a value from the catalog/enum. |
| `bridge_unavailable` | The desktop app is closed or the bridge file is stale; start the app. |
| `command_failed` | The app rejected the call; read `message`. |

## Recipes

### Show a graph to the human
`get_canvas_state` → `list_perspectives` → `open_perspective` (or
`run_search` / `load_sample`) → `apply_layout` → `fit` → `set_status`.

### Build a graph from scratch
`get_schema` → `create_node` ×N (keep temp ids) → `create_edge` ×M →
`sync_drafts({applySchema:true})` → `apply_layout` → `set_style` (color/icon/
caption per type) → `fit` → `save_perspective`.

### Find key players
`get_scene` → `run_algorithm({kind:"pagerank"})` → `get_analysis` →
`select` top ids → `open_inspector` → `set_status` → `save_perspective`.

### Answer a question about a graph
`list_projects` → `get_project({id})` (counts) → if needed
`open_project({id})` (announce: switches the shared canvas) →
`get_canvas_state` → `get_schema` → `get_scene`/`get_viewport` (small) →
`get_analysis` → `run_search`/`get_focus` for a specific entity → answer with
the project label and scope. Use the database MCP for arbitrary Cypher
aggregates/paths. Never mix two projects in one answer; collect per-project
summaries to compare.

## References

- [`references/tool-reference.md`](references/tool-reference.md) — every tool and argument.
- [`references/workflows.md`](references/workflows.md) — end-to-end recipes.
- [`references/agent-reliability.md`](references/agent-reliability.md) — state/revision discipline, temp ids, scale, timeouts, recovery, naming, call shapes, icons.
- [`references/data-and-drafts.md`](references/data-and-drafts.md) — draft/sync/schema details.
- [`references/analysis.md`](references/analysis.md) — algorithms and overlays.
- [`references/projects-and-perspectives.md`](references/projects-and-perspectives.md) — projects and saved scenes.
- [`references/errors-and-troubleshooting.md`](references/errors-and-troubleshooting.md) — error codes and fixes.
- [`references/examples.md`](references/examples.md) — prompts and examples.
- [`references/mcp-setup.md`](references/mcp-setup.md) — host setup.

### Investigate a path
`select` the two ends → `set_analysis_ends({from,to,run:true})` or
`run_algorithm({kind:"path",from,to})` → `get_analysis` →
`save_perspective`.

### Save and restore a view
`set_notes` → `save_perspective({name})` → later `list_perspectives` →
`open_perspective({name})`.

### Work with projects
`list_projects` → `get_project` → `open_project` (or `navigate("projects")`
to show the ledger) → do work → `save_perspective`.

### Clean up staged work
`get_drafts` → `discard_drafts({confirm:true})` (or `sync_drafts` if it
should be kept).

## Limits and performance

- `get_scene` defaults to 1000 items (max 10000); `get_viewport.visible` can be
  large on big scenes.
- `get_analysis` returns the full overlay; prefer `info`/`last`/`groups` when
  the full color map is not needed.
- Analysis is worker-backed; long runs may time out at the MCP layer while the
  app keeps running. Poll `get_analysis`.
- `create_project` and bundle/project export/import use native pickers; an
  agent call may need a human and can time out.
- The canvas scene is capped at 10,000 nodes by the app.

## Companion skills (same canvas, different jobs)

- **`graph-craft-code-architecture`** — map repos/packages/libraries/imports/
  services into a visible architecture graph; record agent tasks/decisions.
- **`graph-craft-agent-memory`** — transparent, editable memory graph for user
  preferences, facts, decisions, sessions, sources, confidence, sensitivity.
- **`graph-craft-data-modeling`** — profile a dataset, propose a graph model on
  the canvas, ask for approval, then import/replace with the approved model.
- **`graph-craft-collaboration`** — shared-canvas etiquette: read the user's
  focused node, answer questions, detect user edits, separate concerns into
  projects, and keep agent activity visible.

**One graph per concern.** Create a new project when storing a new repo,
dataset, memory scope, or topic (`Architecture — …`, `Memory — …`,
`Dataset — …`, `Model — …`, `Scratch — …`). Don't mix them.

**User focus/questions:** read `get_canvas_state.selection` → `get_selection`
→ `get_node` → `get_analysis`; answer about the focused node and show it with
`open_inspector`/`focus`/`fit`/`set_status`.

**User edits:** the human can edit the canvas at any time. Re-read
`get_canvas_state`/`get_scene`/`get_node`/`get_drafts`/`get_history`; use
`base_rev`; on `dirty_board`, re-base on the returned patch; never overwrite.

**Transparency:** `set_status` before/after work, `navigate` to show the board,
`save_perspective` checkpoints, and record `Agent`/`Task`/`Decision` nodes in
the architecture/memory graph.

## Setup and references

- MCP setup for humans: [`references/mcp-setup.md`](references/mcp-setup.md)
  and the separate `graph-craft-mcp-setup` skill.
- Full tool list: [`references/tool-reference.md`](references/tool-reference.md)
- Detailed workflows: [`references/workflows.md`](references/workflows.md)
- Drafts/sync/schema: [`references/data-and-drafts.md`](references/data-and-drafts.md)
- Analysis state: [`references/analysis.md`](references/analysis.md)
- Projects/perspectives: [`references/projects-and-perspectives.md`](references/projects-and-perspectives.md)
- Errors/troubleshooting: [`references/errors-and-troubleshooting.md`](references/errors-and-troubleshooting.md)
- Example prompts: [`references/examples.md`](references/examples.md)

Server command (from the repo root):

```bash
npm --workspace packages/canvas-mcp run build
node packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
# observers:
node packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate --scope read
```

The desktop app must be running and logged in. The bridge file is
`<app-data>/ai.graphcraft.relate/canvas-mcp.json` (owner-only, mode 0600).
