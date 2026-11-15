# Agent setup (graph-craft-relate)

Give your AI agents two tool surfaces: the **database MCP** (the graph)
and the **canvas MCP** (this view). The human and the agent share one
live canvas and its perspectives.

Log in to the app first: both MCP surfaces authenticate with your agent
token (`gc_…`, valid 30 days, shown in Settings → Agent access). Logging out
revokes it immediately; the canvas bridge also stops answering until
you log back in.

## 1. Database MCP (Relate native)

Desktop sidecar projects serve Relate's built-in MCP (streamable HTTP):
`read_cypher` (pure reads, safe to auto-approve), `write_cypher`
(gated writes), `get_schema` (sampled perspective). Find the endpoint
and token in the app: dock **Agents** panel, Database MCP section.

Shared `relate serve` (compose) exposes the same tools on its `--mcp`
port with the compose token (`RELATE_AUTH`).

## 2. Canvas MCP (`graph-craft-canvas-mcp`)

A stdio server driving selection, camera, layouts, filters, styles, groups,
live algorithm state, perspectives, draft-first node/edge writes, scene
search/loading, undo/redo, PNG/SVG export, and project CRUD. Add it to your
agent host:

```json
{
  "mcpServers": {
    "graph-craft-canvas": {
      "command": "npx",
      "args": ["-y", "-p", "graph-craft-relate-skills", "graph-craft-canvas-mcp", "--app-id", "ai.graphcraft.relate"]
    }
  }
}
```

If the package is not yet published, run it from this repo:

```bash
cd packages/canvas-mcp && npm run build
node dist/cli.js --app-id ai.graphcraft.relate
```

The server finds the running app through
`<app-data>/canvas-mcp.json` (port + token, owner-only, rewritten every
launch). It fails fast with a typed error when the app is closed. Add
`--scope read` to hide every write tool for observation-only agents.

Agent workflow: `get_canvas_state` → `get_analysis` → act. Stage writes with
`create_node` / `update_node` / `create_edge`, then `sync_drafts`; a schema
change returns `schema_review_required` unless you pass `applySchema: true`.
Mutating calls may carry `base_rev`; on mismatch the call returns
`dirty_board` with the current patch so you can re-base. `get_analysis`
exposes the live kind, progress, overlay, result groups, stats and
limitations; path runs accept `from`/`to` directly.

## 3. Skills + safe mode

```bash
relate skill install   # CLI + Cypher + vector + spatial references, all agents
```

Safe-mode defaults: reads are capped result sets; writes are explicit
tool calls the host can approve; destructive operations (delete node /
edge, drop index) require confirmation parameters, never bare calls.
On canvas, the agent sees selection, viewport and dirty state and gets
`dirty_board` instead of merging over your mid-edit canvas — it
re-bases and retries.

## Troubleshooting

- **Canvas tools time out**: the app window is closed or busy with a long
  human interaction (e.g. a folder picker). The poller keeps draining while
  the window is hidden; a slow command is single-flighted and cannot overlap.
- **`canvas_not_ready`**: the app is on Projects/Data/Settings; open a
  project first. **`import_not_open`**: the import dialog is not open.
- **401 / stale bridge file**: the app restarted; the server re-reads
  the file and retries once.
- **401 on database MCP**: the sidecar token rotates every launch;
  re-copy it from Settings → Agent access.
- **Schema/index issues**: open the Schema panel; unindexed properties
  still search (scans), slowly.
