# Setting up Graph Craft MCP (for humans and agents)

Graph Craft Relate exposes two MCP surfaces:

1. **Canvas MCP** — `graph-craft-canvas-mcp`, a stdio server that drives the
   live canvas, projects, perspectives, analysis, and data staging.
2. **Database MCP** — Relate's native sidecar MCP (`read_cypher`,
   `write_cypher`, `get_schema`) for direct database work.

The canvas MCP is the one you set up in an agent host. The database MCP is
served by the app's sidecar; copy its endpoint and credential from the app.

## Prerequisites

- Graph Craft Relate installed and **running** (desktop/Tauri).
- Logged in. MCP access is bound to the login session; logout revokes it.
- A project open (for canvas tools). The app may be on Projects/Settings; use
  `navigate` or `open_project` to reach the canvas.
- Node.js 22+ (for the stdio server).
- The canvas MCP built at least once.

## 1. Build the canvas MCP server

From the repo root:

```bash
npm install                 # pnpm if the repo uses workspace:* deps
npm --workspace packages/canvas-mcp run build
npm --workspace packages/canvas-mcp test   # optional protocol test
```

The binary entry point is `packages/canvas-mcp/dist/cli.js`.

If the package is published to npm, `npx -y -p graph-craft-relate-skills graph-craft-canvas-mcp` works the
same way. If it is not yet published, use the absolute path to `dist/cli.js`.

## 2. Confirm the app bridge

The desktop shell publishes a discovery file at:

| OS | Path |
|---|---|
| Linux | `~/.local/share/ai.graphcraft.relate/canvas-mcp.json` |
| macOS | `~/Library/Application Support/ai.graphcraft.relate/canvas-mcp.json` |
| Windows | `%APPDATA%\ai.graphcraft.relate\canvas-mcp.json` |

It contains `{ port, token, pid, version }`, is loopback-only, and is written
with owner-only permissions (`0600` on Unix). Never copy the token into a
prompt, a log, or a public config; the server reads the file itself.

Quick check (do not print the token):

```bash
node -e "const j=require(process.env.HOME+'/.local/share/ai.graphcraft.relate/canvas-mcp.json');console.log({port:j.port,pid:j.pid})"
```

If the file is missing or `pid` is dead, start the app.

## 3. Add the server to an agent host

Use the absolute path to `dist/cli.js` and the app id
`ai.graphcraft.relate`.

### Claude Code

CLI:

```bash
claude mcp add --transport stdio graph-craft-canvas -- \
  node /absolute/path/to/packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
```

Or project `.mcp.json` / user config:

```json
{
  "mcpServers": {
    "graph-craft-canvas": {
      "command": "node",
      "args": [
        "/absolute/path/to/packages/canvas-mcp/dist/cli.js",
        "--app-id",
        "ai.graphcraft.relate"
      ]
    }
  }
}
```

### Cursor

`~/.cursor/mcp.json` or `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "graph-craft-canvas": {
      "command": "node",
      "args": ["/absolute/path/to/packages/canvas-mcp/dist/cli.js", "--app-id", "ai.graphcraft.relate"]
    }
  }
}
```

### Codex

`~/.codex/config.toml`:

```toml
[mcp_servers.graph-craft-canvas]
command = "node"
args = ["/absolute/path/to/packages/canvas-mcp/dist/cli.js", "--app-id", "ai.graphcraft.relate"]
```

### Windsurf

`~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "graph-craft-canvas": {
      "command": "node",
      "args": ["/absolute/path/to/packages/canvas-mcp/dist/cli.js", "--app-id", "ai.graphcraft.relate"]
    }
  }
}
```

### Generic stdio MCP host

- Command: `node`
- Args: `/absolute/path/to/packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate`
- Transport: stdio
- Environment: none required (the server reads the bridge file).

### Read-only observers

Add `--scope read` to the args. The server then exposes only read-only tools
(no writes, no deletes, no sync). Use this for dashboards, review agents, and
any agent that should not change the graph.

```json
"args": ["/abs/path/dist/cli.js", "--app-id", "ai.graphcraft.relate", "--scope", "read"]
```

## 4. Verify

In the agent, call these tools in order:

1. `get_canvas_state` → should return `{ board, project, projectLabel, rev, … }`.
2. `list_projects` → should include your project with `current: true` on the
   open one.
3. `get_scene` → `{ nodes, edges, totalNodes, totalEdges, truncated }`.
3. `get_schema` → `{ types, props, edges, fields, caps }`.
4. `get_algorithm_catalog` → algorithms and defaults.
5. `get_view_state` → layout, filters, theme, perspective.

If these work, the canvas MCP is live. Try `set_status({message:"MCP connected"})`
to confirm a write round-trip (it is display-only).

## 5. Database MCP (Relate native)

Desktop sidecar projects serve Relate's built-in MCP over streamable HTTP:

- Tools: `read_cypher` (reads), `write_cypher` (gated writes), `get_schema`.
- Endpoint and credential: app → **Agents** panel or **Settings → Agent
  access** (Database MCP section). The credential is the login-bound agent
  token (`gc_…`, 30-day expiry).
- The sidecar binds loopback by default. Shared-server mode
  (`docker-compose.yml`) exposes the same tools over the network with the
  compose token.
- Logout closes the sidecar and revokes the credential; re-copy after login.
- Prefer the canvas MCP for view/data-workbench work; use the DB MCP for
  bulk Cypher reads/writes that are not scene operations.

## 6. Security notes

- The canvas bridge is loopback-only, Bearer-token authenticated, and the
  discovery file is owner-only.
- The same token gates both surfaces; logout rotates the bridge token to an
  unguessable value, deletes the discovery file, and closes the sidecar.
- Destructive canvas tools require exact labels/names or `confirm: true`; the
  app enforces this too, not just the MCP server.
- The system database (users/sessions/tokens/registry) is never exposed over
  MCP.
- Do not paste the bridge token or DB credential into prompts, issues, or
  screenshots. The server reads the file itself.

## 7. Multiple agents

- One **editor** agent and any number of **reader** agents is the safe default.
- Readers: add `--scope read`.
- Agents share the same canvas. Use `base_rev`/`dirty_board` to avoid
  overwriting each other, and use `set_status` to announce what you are doing.
- Each host needs its own MCP entry; they all point at the same bridge file.
- Use perspectives as checkpoints before big relayouts or analysis runs.

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| `bridge_unavailable` / bridge file not found | Start the desktop app; check the app-data path. |
| `Desktop app not running (stale bridge file)` | The pid in the file is dead; restart the app. |
| `Bridge rejected the token` | The app restarted/rotated the token; the server re-reads the file and retries once. If it persists, re-copy from Settings. |
| `canvas_not_ready` | The app is on Projects/Data/Settings; call `navigate({route:"canvas"})` or `open_project`. |
| `timeout` | The app is busy (folder picker, long analysis, export). Poll `get_analysis` or retry; camera/selection/layout tools are idempotent. |
| `import_not_open` | Open the Import dialog before `get_import_model`/`propose_import_model`. |
| `unknown_project` | Use `list_projects`; do not invent ids. |
| `confirmation_mismatch` | Pass the exact label/name/caption from the error message. |
| `schema_review_required` | Inspect the returned schema, get human approval, retry `sync_drafts({applySchema:true})`. |
| Tools missing after `--scope read` | That is expected; remove `--scope read` for editor agents. |
| App closed mid-run | Restart the app; the bridge file is rewritten on launch. |

## 9. Updating

```bash
npm --workspace packages/canvas-mcp run build
# restart the agent host so it respawns the stdio server
```

The server version is reported in its MCP `initialize` response; keep the
agent host config pointing at the rebuilt `dist/cli.js`.
