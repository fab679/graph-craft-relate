# MCP plan: canvas MCP + database MCP — detailed

Every craft gives the user's agents two tool surfaces over MCP. The human
and the agent share one live canvas and its perspectives: the agent can
prepare a view, run an analysis, or stage edits while the human watches,
adjusts and approves — or the human drives while the agent fetches and
structures data in the background.

Status: the browser-side canvas bridge (v0 foundation) exists —
`window.__graphCraftCommands` + `BroadcastChannel("graph-craft-canvas")`
(see `packages/app-core/src/mcpBridge.ts`,
`packages/app-core/src/canvasCommands.ts`, and
`apps/graph-craft-relate/MCP.md`). This doc details the full design:
database MCP per craft, the canvas MCP server package, the desktop
bridge, and the agent setup.

## Surfaces at a glance

| Surface | Relate craft | Dgraph craft |
|---|---|---|
| Database MCP (data plane) | Native: sidecar `relate serve --mcp` | To build: `read_dql` / `write_dql` / `get_schema` |
| Canvas MCP (view plane) | Shared `packages/canvas-mcp` server (both crafts, one implementation) | Same server, adopted unchanged |
| Agent skills | Relate's skill bundle + our canvas skill | Our canvas skill + Dgraph MCP docs |

## Database MCP (data plane)

### Relate (native, adopted — Slice 2/5)

`relate serve --mcp <port>` serves Relate's built-in MCP over streamable
HTTP: `read_cypher` (pure reads, auto-approvable), `write_cypher` (gated
writes), `get_schema` (sampled perspective). One process, one store, one
generated token printed at startup; binds loopback by default. Our
contribution is not a server but the integration:

- The desktop app spawns the sidecar with `--mcp <free-port>` and shows
  the endpoint + token handling in Settings → Agent access (and the
  Projects-page setup modal); the canvas Agents panel shows live session
  status instead.
- Agent setup docs: `relate skill install` + our canvas skill, safe-mode
  defaults (reads capped, writes explicit, destructive ops confirmed).
- Shared-server mode (`docker-compose.yml`): same tools over the network
  with the configured token.

### Dgraph (to build — after relate proves the shape)

An equivalent Dgraph MCP with the same envelope discipline:
`read_dql` (queries only), `write_dql` (mutations + schema alter, gated),
`get_schema` (types, predicates, indexes, sampled edges). Small results,
explicit limits, typed errors. Tracked in
`apps/graph-craft/src/store/TODO.md` (Slice 5+).

### Rules for both

- Reads default to capped result sets; every list tool takes an explicit
  limit.
- Writes are explicit tool calls the host can approve; nothing writes as
  a side effect of a read.
- Destructive operations (delete node/edge, drop index) require
  confirmation parameters, never bare calls.
- Errors are typed (`unknown_project`, `dirty_board`, `query_failed`,
  …) so agents can react instead of guessing.
- The system database is invisible to MCP: no tool lists, reads, or
  writes it, and no MCP surface serves its store.

### MCP authentication (login-bound tokens)

Both MCP surfaces authenticate with the logged-in user's agent token
(`gc_…`, 30-day expiry, minted at login, pruned on start): the canvas
bridge compares it per request (rotated live on login/logout via
`mcp_set_agent_token`, so logout kills agent access at once), and the
sidecar serves its DB MCP behind it as the Basic credential. The Agents
panel shows the token (copyable) and its expiry. No session, no MCP.

## Canvas MCP (view plane) — Slice 5

One TypeScript implementation in `packages/canvas-mcp`, used by both
crafts — it drives `@graph-craft/canvas` through the app, not the
database.

### The choke point (already decided)

All canvas commands execute through `window.__graphCraftCommands`,
registered by `Explorer.tsx` and wired to the same handlers the human's
clicks use (`packages/app-core/src/canvasCommands.ts`). The agent can
never drive something the human couldn't, and both see the same canvas.
Transports plug in *beside* the existing `BroadcastChannel` bridge:

- Browser/web today: `BroadcastChannel("graph-craft-canvas")` +
  `window.postMessage` (`startCanvasMcpBridge`).
- Desktop (Slice 5): the Rust loopback bridge + a frontend poller that
  executes dequeued commands through the same registry.

### Tool surface

Shipped (81 tools) in five groups:

- **Session + view**: `get_canvas_state` (board, project, selection, view,
  dirty, layout, filters, group/perspective counts, analysis summary, rev),
  selection/camera (`select`, add/remove/all, `focus`, `fit`, view, zoom,
  pan, viewport, positions, move), filters/settings/schema, layouts, styles.
- **Groups + analysis**: group CRUD/collapse/expand; `run_algorithm`
  (including path with explicit ends) returns live state; `get_analysis`
  exposes running/progress/info/result kind/overlay/result groups/stats/
  limitations; `set_analysis_ends`, `save_analysis_groups`, cancel/clear.
- **Perspectives**: list/get/open/save/delete (exact-name confirmation)/
  export/import.
- **Data**: scene reads (paginated, props/positions opt-in), node detail,
  draft reads, draft-first writes (`create_node`, `update_node`,
  `create_edge`), destructive deletes with confirmation, `sync_drafts`
  (schema changes require explicit `applySchema`), `discard_drafts`,
  sample/search/load-to-scene, undo/redo, PNG/SVG/perspective export.
- **Projects**: list/get/open/create/rename/duplicate/delete (exact-label
  confirmation, registry-validated). Deleting the open project switches to
  another project first. `import_neo4j` pulls a Neo4j/Aura subgraph over the
  HTTP Query API v2 into a new project (`targetDir`/`parentDir`; `envFile`
  preferred over passing a password).

Every tool returns a text/JSON result or a typed error envelope
`{ error, message, … }` with codes such as `dirty_board`,
`canvas_not_ready`, `unknown_project`, `unknown_node`,
`confirmation_mismatch`, `schema_review_required`, `timeout`,
`import_not_open`. `dirty_board` includes the current patch so the agent
can re-base. Timeouts: ~12s per command; the app may still apply a late
call (camera/selection/layout tools are idempotent). Destructive
confirmations are enforced inside the app command layer as well as in the
server, so a direct bridge client cannot bypass them. `--scope read` hides
every write tool.

### Desktop bridge protocol (Rust side)

Loopback-only HTTP, one ephemeral token per app run (shown in
Settings → Agent access, never logged). Three endpoints:

- `POST /cmd` `{ id, cmd, args? }` → `{ accepted: true }` — enqueues.
- `GET /result?id=` → `pending | { ok, result? , error? }` — the MCP
  server long-polls (≤10s).
- `GET /patch` → `{ project, selection, view, dirty, at }` and
  `POST /patch` (frontend heartbeat with the same body) — the live
  canvas snapshot for the dirty-board protocol.

The Rust core holds a command queue, a result map, and the latest patch.
It executes nothing and stores no graph data.

### Frontend poller (core side)

A `useMcpPoller` hook (only active under Tauri): every ~300ms it dequeues
via `invoke`, runs each command through `window.__graphCraftCommands`,
posts results back, and heartbeats the patch snapshot. It single-flights
commands (a slow analysis cannot overlap the next poll) and keeps draining
while the window is hidden, so agents can work on a canvas the human is not
looking at. Off-canvas boards answer canvas commands with the typed
`canvas_not_ready` error. Payloads stay small: ids, viewports, layout
names; PNG/SVG blobs only for export tools.

### Dirty-board protocol

Before applying a mutating command, the poller compares the command's
`base_state` (optional: selection/viewport revision the agent saw)
with the live canvas. On mismatch it answers `dirty_board` with the
current patch instead of merging — the agent re-bases and retries.
Read-only tools (`get_*`, exports) never trigger it. Reader scopes can
observe; only editor scopes can drive or write.

### Server packaging

`packages/canvas-mcp/`: stdio MCP server, zero graph dependencies, one
dependency on nothing but the MCP SDK + fetch. Published with the other
`@graph-craft/*` packages (Slice 6). Settings → Agent access shows the exact
stdio command (`npx -y -p graph-craft-relate-skills graph-craft-canvas-mcp --bridge <url> --token …`)
to paste into Claude Code / Cursor / Codex / Windsurf configs.

## Agent skills

Ship a skill pack installed next to Relate's own skill, teaching agents:

- connection (endpoint, key scopes, discovery, first calls)
- read/search/answer recipes over the graph
- write recipes (append/update/delete, save/duplicate graphs)
- canvas driving + live collaboration rules (dirty-board, announce
  before big relayouts, never fight the human's selection)
- troubleshooting (auth, scopes, rate limits, schema/index issues)

## Milestones

1. (Slice 5a) Canvas MCP v0: `packages/canvas-mcp`, Rust bridge,
   frontend poller, selection/camera/layout/export tools
2. (Slice 5b) Analysis + groups + styling tools; live patch stream
   with the dirty-board protocol
3. (Slice 5+) Dgraph database MCP at parity with Relate's surface
4. (Slice 5+) Skill pack + gallery flows (publish/import a perspective
   via agent)
