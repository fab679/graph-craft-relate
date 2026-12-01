# Canvas MCP tool reference (85 tools)

Legend: **R** read-only, **W** write, **D** destructive (explicit confirmation).
`base_rev` is accepted on most writes and triggers `dirty_board` on mismatch.

## Session, boards, view

| Tool | R/W | Args | Returns / notes |
|---|---|---|---|
| `get_canvas_state` | R | — | board, route, project + label, selection, view, dirty, scene counts, layout, hidden filters, group/perspective counts, analysis summary, `rev`. |
| `navigate` | W | `route: canvas\|projects\|data\|settings` | Shows the board. Works from any board. |
| `get_view_state` | R | — | layout, basemap, hops, hideOthers, hiddenTypes, hiddenRel, style, relStyle, paletteOffset, selection, view, viewport, theme, themeChoice, accent, panel, notes, pathRel, time, perspective, groups, analysis summary. |
| `set_view_filters` | W | `hiddenTypes?`, `hiddenRel?`, `hops?` (0–5), `hideOthers?`, `basemap?` | Visibility filters. |
| `get_settings` | R | — | theme, themeChoice, accent, panel, target, displayName, syncLabel, searchLimits. |
| `set_theme` | W | `theme: light\|dark\|system` | Theme choice. |
| `set_accent` | W | `accent: indigo\|forest\|sunset` | Accent. |
| `set_search_limits` | W | `limit` (10–10,000), `per` (1–100) | Search/pattern result cap and neighbours-per-expand cap. |
| `set_panel` | W | `panel`: `layout`, `focus`, `analyze`, `time`, `groups`, `scenes`, `settings`, `help`, `schema`, `agents`, `layers`, or `null` | Open/close a dock panel. |
| `set_status` | W | `message` (≤500 chars) | Status line message. |
| `get_schema` | R | — | types, props, edges, fields, caps (scalarTypes, hiddenTypes, edgeType, typeNoun, propNoun). |
| `get_history` | R | — | canUndo, canRedo, past, future. |
| `undo` / `redo` | W | — | Scene membership/draft history. Sync clears history. |

## Selection, camera, positions

| Tool | R/W | Args | Notes |
|---|---|---|---|
| `get_selection` | R | — | node ids |
| `get_focus` | R | — | selection + focused node (cat, labels, props, degree, neighbours, groups) + analysis/view/perspective; the common-ground read for "what is this?" |
| `select` | W | `ids: string[]` | Replaces selection; updates engine + app state. |
| `add_to_selection` | W | `ids` | Adds. |
| `remove_from_selection` | W | `ids` | Removes. |
| `select_all` | W | — | All scene nodes. |
| `focus` | W | `id` | Center/zoom one node. |
| `fit` | W | `ids?` | Fit ids or all. |
| `get_view` | R | — | `{x,y,k}`. |
| `set_view` | W | `x`, `y`, `k` | Camera. |
| `zoom` | W | `factor` | Multiplies zoom. |
| `pan` | W | `dx`, `dy` | Screen pixels. |
| `get_viewport` | R | — | camera, size, visible ids. |
| `get_positions` | R | `ids?` | World coordinates. |
| `move_node` | W | `id`, `x`, `y` | Move one node. |

## Layout, style, groups, display

| Tool | R/W | Args | Notes |
|---|---|---|---|
| `apply_layout` | W | `layout`: `force`, `atlas`, `circular`, `grid`, `radial`, `tree`, `treeH`, `concentric`, `cluster`, `geo`, `timeline`, `bipartite` | `tree` = top-down, `treeH` = left-right. |
| `set_style` | W | `type`, `kind?: node\|rel`, `patch` | Node: color, icon, caption, imageProp. Rel: color only. `caption` is a property name used as the node label (`name`, `title`, `id`, …); `imageProp` is a property holding an image URL (`http(s):`, `data:`, `blob:`, `/`). Per category, not per node. Use canvas icon names (`person`, `shield`, `building`, `pin`, `event`, `bank`, …). |
| `get_groups` | R | — | saved groups (counts, collapsed, visibility) + analysis result groups. |
| `create_group` | W | `nodeIds?`, `name?` | Defaults to the current selection. |
| `update_group` | W | `id`, `name?`, `color?`, `description?`, `visibility?: shown\|bubbleOff\|hidden` | |
| `delete_group` | D | `id`, `confirm` (exact name) | |
| `collapse_group` / `expand_group` | W | `id` | |
| `open_inspector` | W | `id` | Show the detail card. |
| `open_edge` | W | `source`, `target`, `pred` | Show the relationship card. |
| `close_inspector` | W | — | |
| `export_png` | R | — | Returns an image content block. |
| `export_svg` | R | — | SVG markup text. |
| `get_import_model` | R | — | Only while the Import dialog is open; else `import_not_open`. |
| `propose_import_model` | W | `model: {entities[], rels[]}` | Validated; only while the dialog is open. |

## Analysis

| Tool | R/W | Args | Notes |
|---|---|---|---|
| `get_algorithm_catalog` | R | — | algorithms (id/label/note) + defaults. |
| `run_algorithm` | W | `kind`, `params?`, `from?`, `to?` | Kinds: path, wave, ego, components, communities, pagerank, betweenness, degree, closeness, eigenvector, cycles, hits, kcore, bridges, radius. Returns the settled analysis state. |
| `get_analysis` | R | — | kind, running, progress, info, resultKind, params, ends, overlay, groups, nodeStyles, last (stats/limitations/hasResult). |
| `set_analysis_ends` | W | `from?`, `to?`, `run?` | Set path ends; `run:true` runs when both exist. |
| `save_analysis_groups` | W | — | Result groups → user groups; clears analysis. |
| `cancel_analysis` | W | — | |
| `clear_analysis` | W | — | Clears overlay/result state. |

## Perspectives

| Tool | R/W | Args | Notes |
|---|---|---|---|
| `list_perspectives` | R | — | name, ids, version, hasView, hasAnalysis, hasGroups. |
| `get_perspective` | R | `name` | Full scene JSON. |
| `open_perspective` | W | `name` | Restores scene/view/styles/groups/analysis and current name/notes. |
| `save_perspective` | W | `name?` | Explicit name; defaults to Scenes panel name or “Scene N”. |
| `set_notes` | W | `notes` (≤5000) | Scene notes saved with the perspective. |
| `delete_perspective` | D | `name`, `confirm` (exact name) | |
| `export_perspective` | R | `name?` | JSON for a saved name, or the current scene. |
| `import_perspective` | W | `scene`, `mode?` (`replace`/`merge`), `asDrafts?` | Embedded snapshot data becomes drafts by default; `mode: "merge"` dedupes against nodes already on the canvas. |

## Scene reads and data writes

| Tool | R/W | Args | Notes |
|---|---|---|---|
| `get_scene` | R | `limit?` (default 1000, max 10000), `offset?`, `includeProps?`, `includePositions?` | nodes (id, label, cat, labels, degree, optional props/positions) + edges (source, target, pred, optional facets) + totals + truncated. `cat` is the most specific label for multi-label nodes. |
| `get_node` | R | `id` | label, caption, cat, labels, props, degree, neighbours, groups, visible. |
| `get_drafts` | R | — | addedNodes, addedEdges, nodeEdits, edgeEdits, dirtyCount, schemaReview. |
| `create_node` | W | `type`, `label?`, `props?`, `rels?` (`{pred,target,dir?}`), `x?`, `y?` | Stages a draft; returns `{ok,id,label}` with a temp id. |
| `bulk_create` | W | `nodes[]`, `edges[]?`, `sync?`, `applySchema?`, `limit?` | Stages many nodes/relationships as drafts in one call; edges resolve by key/name/id; dedupes against the canvas. `limit` caps this import (default 10,000; pass a smaller subset if needed); `sync:true` writes immediately. |
| `update_node` | W | `id`, `set?`, `del?`, `types?` | Stages property edits. |
| `create_edge` | W | `source`, `target`, `pred` | Stages a relationship; both endpoints must be on the canvas. `source` may equal `target` for a self-loop. |
| `update_edge` | W | `source`, `target`, `pred`, `set?`, `del?` | Add/update or remove relationship properties (facets) independently, like node properties. |
| `delete_node` | D | `id`, `confirm` (caption or label) | Immediate DB delete. |
| `delete_nodes` | D | `ids`, `confirm: true` | Bulk DB delete; incident relationships go too. |
| `delete_edge` | D | `source`, `target`, `pred`, `confirm: true` | Immediate DB delete. |
| `delete_edges` | D | `edges[{source,target,pred}]`, `confirm: true` | Bulk relationship delete. |
| `sync_drafts` | W | `applySchema?` | Writes staged work. Returns `{ok,nodes,edges,edits,remap}` or `schema_review_required` + `schema`. |
| `discard_drafts` | D | `confirm: true` | Drops staged work. |
| `load_sample` | W | — | Shows a sample; seeds the sample graph if the DB is empty. |
| `run_search` | W | `query`, `limit?` (≤10,000) | Parses the app query syntax and adds matches to the scene. Text is case-insensitive; terms work in structural patterns. |
| `add_to_scene` | W | `ids` | Scene membership only. |
| `remove_from_scene` | W | `ids` | Scene membership only. |
| `keep_only` | W | `ids?` | Keeps the given ids (or the current selection) and removes every other node from the scene; data is untouched. |

Search forms: natural (`Person acted in Movie`, `Person name "Tom Cruise" ACTED_IN Movie`), structural (`(any)-(any)-(any)`, `(Person)-[:ACTED_IN]->(Movie)`), and terms (`(Tom Cruise)-(ACTED_IN)-movies`, `(Keanu Reeves)-(acted_in)-(Movie)`, `(any)-(acted_in)-(any)`).

## Projects

| Tool | R/W | Args | Notes |
|---|---|---|---|
| `list_projects` | R | `limit?`, `offset?` | id, kind, label, detail, current. Paginated (default 100, max 1000). |
| `get_project` | R | `id?` | Ref, current, DB info (nodes/rels/bytes). Omit id for the open project. |
| `open_project` | W | `id` | Registry-validated; switches project/canvas. |
| `create_project` | W | `label` | Starts empty. Creates under the configured default project folder (Settings → Default project folder); no native folder picker. |
| `rename_project` | W | `id`, `label` | Path projects change id; re-list. |
| `duplicate_project` | W | `id`, `label` | Desktop only. |
| `delete_project` | D | `id`, `name` (exact label) | Switches away from the open project first; only-project refused. |
| `import_neo4j` | W | `label`, `query`, `targetDir?`/`parentDir?`, `envFile?` or `uri`/`username`/`password`, `database?`, `allowPlaintext?`, `open?` | Pulls a Neo4j/Aura subgraph via HTTP Query API v2 into a **new** project. `envFile` (0600) is preferred over passing a password. Existing projects are never modified. Returns `{project,nodes,rels,summary}`. |

## Limits and conventions

- Every list tool has a limit; `get_scene` is paginated.
- Reads never mutate. Writes are explicit.
- Destructive tools always take a confirmation value; do not bypass.
- `base_rev` is optional but recommended on writes after reading state.
- `--scope read` hides every W/D tool at the server.
- Errors are typed JSON; see `errors-and-troubleshooting.md`.
