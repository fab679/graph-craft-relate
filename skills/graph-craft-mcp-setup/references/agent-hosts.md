# Agent host configuration

All examples use the absolute path to the built server. Replace
`/abs/path/to/packages/canvas-mcp/dist/cli.js` with your checkout path. If the
npm package is published, `npx -y -p graph-craft-relate-skills graph-craft-canvas-mcp --app-id
ai.graphcraft.relate` can replace the `node …` command.

## Claude Code

CLI:

```bash
claude mcp add --transport stdio graph-craft-canvas -- \
  node /abs/path/to/packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
```

Project `.mcp.json` or user config:

```json
{
  "mcpServers": {
    "graph-craft-canvas": {
      "command": "node",
      "args": [
        "/abs/path/to/packages/canvas-mcp/dist/cli.js",
        "--app-id",
        "ai.graphcraft.relate"
      ]
    }
  }
}
```

Read-only:

```bash
claude mcp add --transport stdio graph-craft-canvas-read -- \
  node /abs/path/to/packages/canvas-mcp/dist/cli.js \
  --app-id ai.graphcraft.relate --scope read
```

## Cursor

`~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project):

```json
{
  "mcpServers": {
    "graph-craft-canvas": {
      "command": "node",
      "args": [
        "/abs/path/to/packages/canvas-mcp/dist/cli.js",
        "--app-id",
        "ai.graphcraft.relate"
      ]
    }
  }
}
```

Restart Cursor or reload MCP servers after editing.

## Copilot CLI

```bash
copilot mcp add graph-craft-canvas -- \
  node /abs/path/to/packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
copilot mcp list
```

Skills: Copilot discovers personal skills in `~/.copilot/skills/` and
`~/.agents/skills/`, so the global install covers it.

## Copilot in VS Code

`~/.config/Code/User/mcp.json` (user) or `.vscode/mcp.json` (workspace):

```json
{
  "servers": {
    "graph-craft-canvas": {
      "type": "stdio",
      "command": "node",
      "args": [
        "/abs/path/to/packages/canvas-mcp/dist/cli.js",
        "--app-id",
        "ai.graphcraft.relate"
      ]
    }
  },
  "inputs": []
}
```

## Muse

```bash
muse mcp add graph-craft-canvas --user -- \
  node /abs/path/to/packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
muse mcp list --user
```

Skills: `muse skills install /path/to/skills/graph-craft-canvas --scope user`
(or run the repo's `scripts/install-graph-craft-skills.sh`, which does this for
the whole pack).

## Codex

CLI:

```bash
codex mcp add graph-craft-canvas -- \
  node /abs/path/to/packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
codex mcp list
```

`~/.codex/config.toml`:

```toml
[mcp_servers.graph-craft-canvas]
command = "node"
args = [
  "/abs/path/to/packages/canvas-mcp/dist/cli.js",
  "--app-id",
  "ai.graphcraft.relate"
]
```

Read-only adds `"--scope", "read"` to the args array.

## Windsurf

`~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "graph-craft-canvas": {
      "command": "node",
      "args": [
        "/abs/path/to/packages/canvas-mcp/dist/cli.js",
        "--app-id",
        "ai.graphcraft.relate"
      ]
    }
  }
}
```

## Generic stdio MCP host

- Command: `node`
- Args: `/abs/path/to/packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate`
- Transport: stdio
- Environment: none required.
- Optional: `--bridge-file /path/to/canvas-mcp.json` if the app data lives
  somewhere non-standard.
- Optional: `--scope read` for observers.

## Multiple agents

Each host gets its own entry. They all read the same bridge file, so they see
the same live canvas. Recommended:

- one `graph-craft-canvas` editor,
- one or more `graph-craft-canvas-read` readers with `--scope read`,
- use `base_rev`/`dirty_board` and `set_status` to coordinate.

## Verifying a host config

1. Start the app and log in.
2. Start the host; it should list 78 tools (editor) or the read-only subset.
3. Call `get_canvas_state`.
4. Call `set_status({message:"MCP connected"})` (editor only).

If the host reports no tools, check the command path and that the app is
running. If it reports `bridge_unavailable`, the discovery file is missing or
stale.
