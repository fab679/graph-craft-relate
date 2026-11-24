# Errors and troubleshooting

Errors are JSON text with `isError: true`:

```json
{"error":"confirmation_mismatch","message":"pass confirm \"Moretti Crime Family\""}
```

`dirty_board` also carries `patch`; `schema_review_required` carries `schema`.

## Codes

| Code | Cause | Fix |
|---|---|---|
| `dirty_board` | `base_rev` does not match the live board (human changed selection/view/layout/dirty/scene/analysis). | Re-base on `patch` (the current snapshot), then retry with its `rev`. |
| `canvas_not_ready` | The app is on Projects/Data/Settings, or Explorer is not mounted. | `navigate({route:"canvas"})` or `open_project`. |
| `canvas_unavailable` | A canvas command is not registered (wrong board/build). | Check the app build/board; project commands still work. |
| `unknown_project` | Id not in the registry. | `list_projects`; use a returned id. |
| `unknown_node` | Node not in the scene/DB. | `get_scene` / `get_node`; use real ids, not stale temp ids. |
| `unknown_group` | Group id not found. | `get_groups`. |
| `unknown_perspective` | Name not saved. | `list_perspectives`. |
| `confirmation_mismatch` | Confirmation value does not equal the exact label/name/caption. | Use the value in `message`. |
| `confirmation_required` | Destructive tool missing `confirm`. | Pass the required confirmation. |
| `schema_review_required` | `sync_drafts` found new types/predicates/index changes. | Inspect `schema`; get human approval; retry `sync_drafts({applySchema:true})`. |
| `timeout` | The app did not answer in ~12s (long analysis, folder picker, export, busy). | Poll `get_analysis`, retry idempotent tools (`select`, `set_view`, `apply_layout`), or wait for the human. |
| `import_not_open` | Import-model tools need the Import dialog. | Open the dialog; then `get_import_model`/`propose_import_model`. |
| `invalid_layout` | Layout name not in the catalogue. | Use `force`, `atlas`, `circular`, `grid`, `radial`, `tree`, `treeH`, `concentric`, `cluster`, `geo`, `timeline`, `bipartite`. |
| `invalid_algorithm` | Algorithm name not in the catalogue. | `get_algorithm_catalog`. |
| `invalid_panel` | Panel id not valid. | `layout`, `focus`, `analyze`, `time`, `groups`, `scenes`, `settings`, `help`, `schema`, `agents`, `layers`, or `null`. |
| `invalid_theme` / `invalid_accent` | Value outside the enum. | `light/dark/system`; `indigo/forest/sunset`. |
| `export_failed` | PNG render failed (tainted canvas/unexpected payload). | Try `export_svg`, or clear cross-origin images. |
| `bridge_unavailable` | App closed, bridge file missing/stale, or token rejected. | Start the app; the server re-reads the bridge file and retries 401 once. |
| `command_failed` | App rejected the command; read `message`. | Usually an invalid id/arg or a backend error. |

## Board gating

- Canvas tools: `canvas` board only.
- Project tools + `navigate`: every board.
- `get_canvas_state` and `list_projects` are the safe "where am I" calls.

## Bridge / auth

- The desktop shell publishes `<app-data>/ai.graphcraft.relate/canvas-mcp.json`
  (`port`, `token`, `pid`, `version`) with mode `0600`.
- The server reads it per call, so app restarts heal. A dead pid means the app
  is closed.
- Logout rotates the bridge token to an unguessable value, deletes the file,
  and closes the sidecar (DB MCP credential dies with the session).
- A 401 triggers one re-read/retry; persistent 401 means re-copy the token
  from Settings/Agents after login.

## Long operations

- Analysis is worker-backed. `run_algorithm` waits for the settled state, but
  very large graphs can exceed the MCP timeout. Poll `get_analysis` until
  `running` is false; the app keeps computing.
- `create_project`, bundle export/import, and project export use native
  pickers. They may wait for a human; a timeout does not mean the app failed.
- `export_png` can take seconds on large canvases.
- **A timeout is not proof of failure.** A create/sync/style/layout may have
  applied after the MCP stopped waiting. Before retrying, read
  `get_canvas_state`, `get_drafts`, `get_view_state`, or `get_scene`. Only then
  retry, and avoid duplicating staged nodes/edges.

## Tool signatures and the catalog

Do not guess a bulk argument shape. The host's tool list carries each tool's
JSON schema; [`tool-reference.md`](tool-reference.md) mirrors it. If a call
fails validation, read the message and use the documented per-call shape.

```js
set_style({type:"Person", kind:"node", patch:{color:"#ef4444", icon:"person", caption:"name"}})
set_style({type:"KNOWS", kind:"rel", patch:{color:"#64748b"}})
// no bulk {node:{…}, relationship:{…}} form
```

For algorithm names use `get_algorithm_catalog`; for layouts/panels/themes use
`get_view_state`/`get_settings` and the enums above. When a tool is unfamiliar,
inspect its schema before calling it rather than experimenting on the shared
canvas.

## Scene pitfalls

- Scene membership is not persisted across project switches/reloads. Open a
  perspective to restore it.
- After `sync_drafts`, temp ids are gone; use `remap` or re-read.
- `get_scene` is paginated (default 1000, max 10000); `truncated: true` means
  there is more.
- The canvas is capped at 10,000 nodes.
- `remove_from_scene` changes membership, not data; `delete_node` deletes data.
- Hidden types/relationships and filters change the visible graph, so
  algorithms run on the filtered graph.

## Data pitfalls

- New types/predicates need schema creation; `sync_drafts` without
  `applySchema` stops at `schema_review_required`.
- A relationship predicate that is a known scalar property is rejected.
- Both endpoints of a staged edge must be on the canvas.
- Deleting a synced node/edge is immediate and not undoable by scene undo.

## Read scope

`--scope read` hides all write/destructive tools. If a tool is missing, check
the agent host args. The server does not expose writes in read scope.

## When in doubt

1. `get_canvas_state` — where is the app?
2. `list_projects` — which project?
3. `get_scene` / `get_schema` — what is loaded?
4. `get_analysis` — what is running?
5. `list_perspectives` — can I restore the view?
6. Read the error `message` and use the exact confirmation value it names.
