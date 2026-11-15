# Vision

Graph-craft is a search-first graph workbench where people **and their AI
agents** explore, shape and share graph perspectives together.

## Independent graph projects

Anyone can spin up an independent graph project in seconds:

- **graph-craft-relate** (first): zero-server. The database runs embedded —
  in the browser via WebAssembly, on the desktop via a Tauri shell with real
  local files — and a project is a durable local store
  (later: a single portable file).
- **graph-craft**: the same experience over Dgraph for teams that need a
  shared server, distribution and scale.

Same features, same canvas, same files discipline — only the database
differs. Each craft lives in its own repository and can be developed,
versioned and shipped independently.

## Agents working hand in hand with data

Users bring AI agents of their choosing. Every craft exposes two MCP
surfaces (see `docs/mcp-plan.md`):

- **Database MCP** — read/write the graph with the agent's own tools
  (Relate ships one natively; graph-craft grows an equivalent Dgraph MCP).
- **Canvas MCP** — drive the shared canvas: selection, camera, layouts,
  algorithms, groups, styling, export.

The agent and the human share the canvas and its perspectives: the agent can
prepare a view, run an analysis, or stage edits while the human watches,
adjusts and approves — or the human drives while the agent fetches and
structures data in the background.

## Community canvases and perspectives

Perspectives (a saved scene: data selection, layout, groups, styles,
analysis overlays) are meant to be **saved, searched and shared**:

- A community gallery where people publish the perspectives they built and
  others import them with one click.
- Closed communities with invited members for private collaboration.
- Provenance stays attached: who built a perspective, from which data, with
  which agent help.

## Desktop

Both crafts ship as desktop apps through a Tauri shell around the same
web apps (see `docs/desktop-port.md`): same interface, same features,
Relate projects as real local files and Dgraph over HTTP — no servers
to manage, no Docker, offline-first.
