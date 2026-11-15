# canvas-mcp

Shared canvas MCP server (both crafts, one implementation): stdio tools
that drive the live canvas through the desktop loopback bridge. It never
touches the database — data tools come from each craft's database MCP.

- `src/cli.ts` — `canvas-mcp [--app-id ID] [--bridge-file PATH] [--scope read|editor]`
- `src/server.ts` — MCP wiring, typed errors, confirmations, read scope
- `src/toolDefs/` — the 81 tool definitions, grouped by concern
- `src/bridge-client.ts` — bounded POST /cmd, GET /result, GET /patch
- `src/bridge-file.ts` — `<app-data>/canvas-mcp.json` discovery

```bash
npm run build        # tsc → dist/
npm test             # protocol tests against a fake bridge (no desktop)
canvas-mcp           # stdio server (after build)
```

The surface covers selection/camera, layouts, filters, styles, groups,
live analysis state (`run_algorithm` + `get_analysis`), perspectives CRUD,
draft-first node/edge writes with `sync_drafts`, scene loading/search,
undo/redo, exports, validated project CRUD, and Neo4j/Aura import
(`import_neo4j` via the engine's HTTP Query API pull).

Full protocol: root `docs/mcp-plan.md`. Agent setup: the relate app's
`docs/agent-setup.md` + the in-app Agents panel.
