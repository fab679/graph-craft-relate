# MCP setup troubleshooting

## The server starts but every call fails

Check, in order:

1. Is the desktop app running? The bridge file is
   `<app-data>/ai.graphcraft.relate/canvas-mcp.json`.
2. Does the `pid` in the file point to a live process? A stale file means the
   app crashed/restarted; start it again.
3. Is the user logged in? The bridge token is login-bound.
4. Is the app on the canvas board? Canvas tools return `canvas_not_ready` on
   Projects/Data/Settings. Use `navigate({route:"canvas"})` or `open_project`.
5. Is the bridge file mode `0600` and readable by the agent's user?

## `bridge_unavailable`

- App closed → start it.
- Stale pid → restart the app.
- Wrong app id → use `ai.graphcraft.relate`.
- Non-standard app-data path → pass `--bridge-file <path>`.

## `Bridge rejected the token` (401)

The app restarted or rotated its token. The server re-reads the bridge file
and retries once. If it persists, log in again and re-copy the credential
from Settings/Agents. Do not hardcode the token in the host config.

## `canvas_not_ready`

The app is on another board. `navigate({route:"canvas"})` or
`open_project({id})`. Project tools work on every board.

## `timeout`

- `create_project` and export/import use native pickers; a human must act.
- Long analyses (betweenness/communities on large graphs) may exceed the MCP
  timeout; poll `get_analysis` until `running` is false.
- PNG export on a large canvas can take seconds.
- Camera/selection/layout tools are idempotent; retry.

## Tools are missing

- `--scope read` hides writes. Remove it for editor agents.
- The agent host may have cached an old tool list; restart it.
- Check that the host points at the rebuilt `dist/cli.js`.

## `unknown_project` / `unknown_node`

- Use `list_projects` / `get_scene` / `get_node`; do not invent ids.
- Temp ids (`tmp:...`) are only valid before `sync_drafts`; after sync use the
  `remap`.

## `confirmation_mismatch`

Pass the exact value named in the error message:

- project → label
- perspective → name
- group → name
- node → caption or label
- edge/drafts → `confirm: true`

## `schema_review_required`

New types/predicates need a schema review. Inspect the returned `schema`,
get human approval, then `sync_drafts({applySchema:true})`. Never auto-approve
schema changes without the human's intent.

## `import_not_open`

`get_import_model` / `propose_import_model` only work while the Import dialog
is open. The agent cannot attach files through these tools; the human opens
the dialog and attaches sources.

## The app's UI does not update after a tool call

- The Projects page reloads its registry on list; if it looks stale, call
  `list_projects` again or use the Refresh button.
- The canvas updates immediately; if it looks frozen, check the app's FPS/
  status line and whether the window is busy.

## Multiple agents conflict

- One editor + readers is safest.
- Use `base_rev` from `get_canvas_state` on writes; handle `dirty_board` by
  re-basing on the returned patch.
- Use `set_status` to announce intent.
- Save perspectives before big relayouts/analysis.

## Logout / token rotation

Logout rotates the bridge token to an unguessable value, deletes the discovery
file, and closes the sidecar. Agents lose access immediately. Log in again to
republish; the server re-reads the file.

## Database MCP issues

- The sidecar endpoint/credential is in the app's Agents/Settings panel.
- The credential is the login-bound `gc_…` token; logout revokes it.
- Shared-server mode uses the compose `RELATE_AUTH` token.
- If the sidecar is not running, open a file-backed project once.
