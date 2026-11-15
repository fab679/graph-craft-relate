# graph-craft-relate-skills

Agent skills for **Graph Craft Relate** — the local-first graph workbench for
the embedded Relate database.

The package installs six skills:

- `graph-craft-canvas` — live canvas, projects, perspectives, analysis,
  draft-first writes, display actions, and safety.
- `graph-craft-mcp-setup` — canvas MCP + Relate database MCP setup for Claude
  Code, Cursor, Codex, opencode, Copilot, Muse, and generic stdio hosts.
- `graph-craft-code-architecture` — map a codebase and agent work onto a graph.
- `graph-craft-agent-memory` — transparent, editable agent memory.
- `graph-craft-data-modeling` — model/import datasets, including Neo4j/Aura.
- `graph-craft-collaboration` — focus/questions, edit detection, project
  separation, and shared-canvas etiquette.

## Install

```bash
# One-off
npx graph-craft-relate-skills

# Global CLI
npm install -g graph-craft-relate-skills
graph-craft-relate-skills

# Choose a directory (no agent links)
npx graph-craft-relate-skills --target ~/.agents/skills

# Inspect
npx graph-craft-relate-skills --list
```

The installer copies the skills into `~/.agents/skills`, links them into
Claude Code, Cursor, opencode, Copilot, Codex, and the generic agent skills
directory, writes the canvas MCP launcher, and configures detected agent
hosts with the canvas MCP entry. Use `--no-mcp` to install only the skills.
Restart agent hosts afterward.

Muse has its own store:

```bash
muse skills install ~/.agents/skills/graph-craft-canvas --scope user
```

## MCP

This package also ships the canvas MCP as one bundled stdio server. The
installer writes a launcher:

```bash
node ~/.agents/bin/graph-craft-canvas-mcp.mjs --app-id ai.graphcraft.relate
```

The package bin is also available directly:

```bash
npx -y -p graph-craft-relate-skills graph-craft-canvas-mcp --app-id ai.graphcraft.relate
```

The Relate database MCP is served by the app's sidecar; the credential is in
Settings → Agent access. See `graph-craft-mcp-setup`.

## License

Proprietary; all rights reserved. See `LICENSE`.
