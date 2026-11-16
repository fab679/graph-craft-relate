---
name: graph-craft-mcp-setup
description: Set up Graph Craft Relate's canvas MCP and Relate database MCP for Claude Code, Cursor, Codex, Windsurf, Copilot, Muse, opencode, or any stdio MCP host. Use when a user asks how to connect an agent to the live Graph Craft canvas, why MCP tools are missing, how to use read-only scope, or how to configure multiple agents.
---

# Graph Craft MCP setup

Two surfaces:

1. **Canvas MCP** — `graph-craft-canvas-mcp` stdio server. Drives the live
   canvas, projects, perspectives, analysis, and staged data writes.
2. **Database MCP** — Relate's native sidecar MCP (`read_cypher`,
   `write_cypher`, `get_schema`).

This skill sets up both. For using the canvas tools, see the
`graph-craft-canvas` skill.

## Prerequisites

- Graph Craft Relate is installed and **running**.
- The user is **logged in**. MCP access is login-bound; logout revokes it.
- A project is open for canvas tools.
- Node.js 22+.
- The canvas MCP is built once.

## Quick start

If the npm package is available:

```bash
npx -y -p graph-craft-relate-skills graph-craft-canvas-mcp --app-id ai.graphcraft.relate
```

From a checkout (works before the package is published):

```bash
npm --workspace packages/canvas-mcp run build
node packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
```

The server finds the running app through:

| OS | Bridge file |
|---|---|
| Linux | `~/.local/share/ai.graphcraft.relate/canvas-mcp.json` |
| macOS | `~/Library/Application Support/ai.graphcraft.relate/canvas-mcp.json` |
| Windows | `%APPDATA%\ai.graphcraft.relate\canvas-mcp.json` |

It contains `{port, token, pid, version}` and is loopback-only, mode `0600`.
The server reads it per call; do not paste the token into prompts or configs.

Add the stdio server to the agent host:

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

Host-specific files and CLI commands: [`references/agent-hosts.md`](references/agent-hosts.md)
(Claude Code, Cursor, Codex, Windsurf, Copilot CLI, Copilot in VS Code, Muse,
generic stdio).

## Read-only agents

Append `--scope read`:

```json
"args": ["/abs/path/dist/cli.js", "--app-id", "ai.graphcraft.relate", "--scope", "read"]
```

This hides every write/destructive tool. Use it for dashboards, reviewers, and
any agent that should only observe.

## Verify

In the agent:

1. `get_canvas_state` → board/project/rev.
2. `list_projects` → current flag.
3. `get_scene` → nodes/edges.
4. `get_schema` → types/props/relationships.
5. `get_algorithm_catalog` → algorithms/defaults.
6. `set_status({message:"MCP connected"})` → a display-only write round-trip.

If the app is on Projects/Settings, canvas tools return `canvas_not_ready`;
call `navigate({route:"canvas"})` or `open_project`.

## Database MCP (Relate native)

- Served by the app's `relate serve` sidecar over streamable HTTP.
- Tools: `read_cypher`, `write_cypher`, `get_schema`.
- Endpoint + credential: app → **Agents** panel or **Settings → Agent access**
  (Database MCP section). The credential is the login-bound `gc_…` token.
- Logout closes the sidecar and revokes the credential; re-copy after login.
- Shared server (`docker-compose.yml`) exposes the same tools with the
  compose token (`RELATE_AUTH`).
- Use the DB MCP for bulk Cypher; use the canvas MCP for scene/view work.

## Multiple agents

- One editor + any number of readers is the safe default.
- Readers use `--scope read`.
- All agents share the same canvas; use `base_rev`/`dirty_board` and
  `set_status` to coordinate.
- Each host needs its own MCP entry; they all point at the same bridge file.
- Save perspectives as checkpoints before big relayouts/analysis.

## Security

- Loopback-only bridge, Bearer auth, owner-only discovery file.
- The same login token gates both surfaces; logout rotates the bridge token,
  deletes the discovery file, and closes the sidecar.
- Destructive canvas tools require exact labels/names or `confirm: true`, and
  the app enforces it too.
- The system database (users/sessions/tokens/registry) is never exposed.

## Install this skill pack

**npm package:**

```bash
npx graph-craft-relate-skills
```

**From a repo that contains the `skills/` folder:**

```bash
npx skills add <owner/repo> -g                 # global, all detected agents
npx skills add <owner/repo>                    # project scope
npx skills add <owner/repo> --agent claude-code
npx skills add <owner/repo> --agent opencode
npx skills add <owner/repo> --agent copilot
npx skills add <owner/repo> --skill graph-craft-mcp-setup
npx skills list

# Muse has its own store:
muse skills install skills/graph-craft-mcp-setup --scope user
npx skills find graph-craft
npx skills remove graph-craft-mcp-setup -g
```

Local install (from this repo):

```bash
./scripts/install-graph-craft-skills.sh
```

## Troubleshooting

See [`references/troubleshooting.md`](references/troubleshooting.md) and the
canvas skill's `references/errors-and-troubleshooting.md`.

Most common:

| Symptom | Fix |
|---|---|
| `bridge_unavailable` / file not found | Start the app; check the app-data path. |
| `canvas_not_ready` | `navigate({route:"canvas"})` or `open_project`. |
| `timeout` | The app is busy (picker/analysis/export); wait or poll. |
| Tools missing | Check `--scope read`; remove it for editor agents. |
| `401` | App restarted/rotated; the server retries once; re-copy if persistent. |

## Default project folder

Settings → **Default project folder** sets where `create_project` and the New
project button create folders. It defaults to `~/Documents/GraphCraftRelate`;
agents use it without opening a native folder picker.
