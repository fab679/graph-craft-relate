# Canvas MCP bridge

The running app exposes live canvas commands at
`window.__graphCraftCommands` and listens for external control messages via:

- `BroadcastChannel("graph-craft-canvas")` and `window.postMessage`
  (same-origin only), and
- the desktop loopback bridge (`POST /cmd`, `GET /result?id=`, `GET /patch`).

`@graph-craft/canvas-mcp` (stdio) drives the desktop bridge. Every command
runs through the same handlers human clicks use, so the agent can never do
something the UI cannot, and both see one canvas.

## Request / response envelope

```json
{ "source": "graph-craft-mcp", "id": "req-1", "cmd": "select", "args": ["nodeA","nodeB"], "base_rev": "…" }
```

```json
{ "source": "graph-craft-canvas", "id": "req-1", "ok": true, "result": null }
```

Commands take at most one argument (the envelope's `args` value);
multi-field commands take a single input object. `base_rev` is optional on
mutating calls: when it does not match the live revision the poller answers
`dirty_board` plus the current patch, and the agent re-bases.

## Tool surface (81 tools)

| Area | Tools |
|---|---|
| Session | `get_canvas_state` (board, project, selection, view, dirty, layout, filters, group/perspective counts, analysis summary, rev) |
| Selection / camera | `select`, `get_selection`, `get_focus`, `add_to_selection`, `remove_from_selection`, `select_all`, `focus`, `fit`, `get_view`, `set_view`, `zoom`, `pan`, `get_viewport`, `get_positions`, `move_node` |
| View state | `get_view_state`, `set_view_filters`, `get_settings`, `set_theme`, `set_accent`, `set_search_limits`, `get_schema`, `set_panel`, `set_status`, `navigate` |
| Layout / style | `apply_layout`, `set_style` |
| Groups | `get_groups`, `create_group`, `update_group`, `delete_group` (exact-name confirm), `collapse_group`, `expand_group` |
| Analysis | `run_algorithm` (kinds incl. path with `from`/`to`), `get_analysis` (live state, overlay, stats, limitations, groups), `get_algorithm_catalog`, `set_analysis_ends`, `save_analysis_groups`, `cancel_analysis`, `clear_analysis` |
| Perspectives | `list_perspectives`, `get_perspective`, `open_perspective`, `save_perspective`, `set_notes`, `delete_perspective` (exact-name confirm), `export_perspective`, `import_perspective` |
| Scene reads | `get_scene` (limit/offset/props/positions), `get_node`, `get_drafts`, `get_history` |
| Data writes (draft-first) | `create_node`, `update_node`, `create_edge`, `delete_node` (exact-caption confirm), `delete_edge` (`confirm: true`), `sync_drafts` (`applySchema` explicit), `discard_drafts` (`confirm: true`) |
| Display / scene loading | `load_sample`, `run_search`, `add_to_scene`, `remove_from_scene`, `open_inspector`, `open_edge`, `close_inspector`, `undo`, `redo` |
| Export | `export_png` (image), `export_svg` (text), `export_perspective` (JSON) |
| Projects | `list_projects`, `get_project`, `open_project`, `create_project`, `rename_project`, `duplicate_project`, `delete_project` (exact-label confirm), `import_neo4j` (new project; `targetDir`/`parentDir`; `envFile` preferred) |
| Import (dialog open) | `get_import_model`, `propose_import_model` |

Notes:

- **Draft-first writes.** `create_node` / `update_node` / `create_edge` stage
  changes in the save-pill drafts; `sync_drafts` writes them. A schema change
  returns `schema_review_required` unless the call passes `applySchema: true`.
- **Typed errors.** Errors are JSON `{ error, message, … }` with codes such as
  `dirty_board`, `canvas_not_ready`, `unknown_project`, `unknown_node`,
  `confirmation_mismatch`, `schema_review_required`, `timeout`,
  `import_not_open`. `dirty_board` carries the current patch.
- **Read scope.** `canvas-mcp --scope read` hides every write tool; the
  default is `editor`.
- **Confirmation at the choke point.** Destructive project/group/perspective
  deletes and node deletes verify the exact human label inside the app, not
  only in the MCP server. Deleting the open project switches to another
  project first (the store closes the sidecar before removing the folder).
- **Neo4j import.** `import_neo4j` runs the engine's `relate pull` against the
  Neo4j HTTP Query API v2 into a **new** project. Pass `targetDir` or
  `parentDir`; pass `envFile` (owner-only `NEO4J_*` env file) or
  `uri`/`username`/`password` (standard `neo4j://`/`bolt://` on 7687 and Aura
  `neo4j+s://` are accepted). Credentials are used once, never persisted, and
  never returned. Existing projects are not modified.
- **Multi-label nodes.** `get_scene`/`get_node`/`get_focus` return `cat` plus
  `labels`. `cat` is the least frequent (most specific) label, so a common
  shared label does not take color/legend preference; style by `cat`.
- **Hidden windows keep working.** The poller drains the bridge even when the
  window is not focused, and single-flights commands so slow runs cannot
  overlap.

## Desktop transport

The shell adds the loopback bridge (per-run Bearer token in
`<app-data>/canvas-mcp.json`, mode `0600`) plus a frontend poller
(`useMcpPoller`) that executes dequeued commands and heartbeats snapshots.
Logout rotates the token to an unguessable value, deletes the discovery file,
and closes the sidecar so the database MCP credential dies with the session.
Full design: root `docs/mcp-plan.md`. Agent setup:
`docs/agent-setup.md`.
