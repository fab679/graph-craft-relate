# Graph Craft Relate

A local-first graph workbench for **Relate**: search, visualize, model, and edit
property graphs on a live canvas — and let AI agents drive the same canvas
through MCP.

## Use case

Relate is an embedded graph database, but exploring a graph still needs a UI.
Graph Craft Relate is that UI: it turns a Relate store into an interactive
canvas for investigations, knowledge graphs, code-architecture maps, supply
chains, and agent memory.

The relationships that matter are the user's own: typed nodes and directed,
property-carrying relationships. The app helps you find them (pattern and term
search), see them (layouts, groups, styles, images), reason about them
(shortest path, centrality, communities), and change them (draft-first edits
with schema review and sync).

Agents are first-class users. The canvas MCP exposes the same projects,
perspectives, search, layouts, analysis, drafts, and bulk import that a person
uses, so an agent can show its work on the canvas instead of only describing it.

## How it uses Relate

- **Mode:** **directory** — each project is a folder containing a Relate store
  in `graph/`. Single-file `.rl` bundles are supported for portable exports and
  imports, and the browser build can run Relate in memory or in OPFS.
- **Why this mode:** local-first and per-project. A project is just a folder
  you can copy, back up, version, or delete; there is no separate database
  server to install or manage. The desktop app starts the embedded `relate`
  sidecar for the open project and stops it when the project closes. Directory
  mode also keeps unrelated datasets apart, which matters when one machine
  holds investigations, demos, and agent memory at the same time.
- **What the graph models:** arbitrary labelled nodes and typed relationships
  with scalar properties (strings, numbers, booleans, datetimes, geo points).
  The app reads labels, relationship types, and sampled properties to build a
  schema view, then uses Cypher for search, hydration, neighbourhood expansion,
  and UNWIND-batched writes. Indexes are suggested and created per label.

## Setup and run

### Use a release

Download the installer for your platform from the releases page and run it.
Linux AppImage, `.deb`, and `.rpm`, and a Windows x64 NSIS installer are
published; the AppImage and Windows builds support signed in-place updates.

On first run, create a project and load the bundled sample graph, or import
your own data. The default project folder is `~/Documents/GraphCraftRelate`
and can be changed in **Settings → Default project folder**.

### Build from source

Prerequisites: Node.js 22+, pnpm, Rust (stable), and the Tauri v2 Linux system
dependencies (`webkit2gtk-4.1`, GTK 3, appindicator, librsvg).

```bash
pnpm install
cd apps/graph-craft-relate
./src-tauri/fetch-binaries.sh   # pinned Relate sidecar for your target
cd ../..
pnpm dev:tauri                  # desktop app in development mode
# or a production bundle:
pnpm build:tauri
```

For a browser-only run (Relate WASM, no desktop sidecar):

```bash
pnpm install
pnpm dev:relate                 # http://localhost:5174
```

First result: create a project, click **Load sample**, then search a pattern
such as `(Person)-[ACTED_IN]->(Movie)` or ask an agent to run it through the
canvas MCP.

## Where the data lives

- Default project root: `~/Documents/GraphCraftRelate/<Project>/` (configurable
  in Settings).
- Persistent Relate store: `~/Documents/GraphCraftRelate/<Project>/graph/`.
- Project metadata: `~/Documents/GraphCraftRelate/<Project>/project.json`.
- Portable single-file exports: `<Project>.rl` (Relate single-file mode).
- Bundled sample data in this repo: `apps/graph-craft-relate/seed/seed.cypher`
  (and `apps/graph-craft-relate/public/seed.cypher`, the copy the app fetches).
- No graph data is committed to this repository; only the Cypher seed scripts
  and the app source live here.

## What's in the box

- Canvas: WebGL/Canvas2D rendering, force/tree/radial/geo layouts, groups,
  node icons and image properties, light/dark themes, Omarchy theme tracking.
- Search: pattern search with typed slots and term filters, value suggestions,
  keep-only selection, up to 10,000 rendered nodes (all or a subset).
- Analysis: shortest path, PageRank, degree, communities, and more, with
  results saved back to perspectives.
- Editing: draft-first node/relationship creation, property and facet edits,
  schema review, bulk permanent delete, undo/redo.
- Import: Neo4j/Aura import over the HTTP Query API, `.graphcraftrelate` scene
  import as drafts, and agent bulk import from CSV/JSON via `bulk_create`.
- Agent integration: `graph-craft-canvas-mcp` (85+ tools) plus installable
  skills for canvas driving, collaboration, agent memory, code architecture,
  and data modeling.

## Repository layout

| Path | Package | Purpose |
|---|---|---|
| `apps/graph-craft-relate` | desktop + web app | Tauri shell, Relate store, Cypher builders |
| `packages/graph-canvas` | `@graph-craft/canvas` | canvas engine |
| `packages/app-core` | `@graph-craft/core` | search, scene, sync, panels, MCP command handlers |
| `packages/canvas-mcp` | `graph-craft-canvas-mcp` | stdio MCP server → desktop bridge |
| `packages/skills-relate` | `graph-craft-relate-skills` | installable agent skills + MCP launcher |

## Docs

- [`docs/install.md`](docs/install.md) · [`docs/release.md`](docs/release.md) ·
  [`docs/updates.md`](docs/updates.md)
- [`docs/architecture.md`](docs/architecture.md) ·
  [`docs/mcp-plan.md`](docs/mcp-plan.md) ·
  [`docs/neo4j-import.md`](docs/neo4j-import.md)
- [`docs/relate-research.md`](docs/relate-research.md) — Relate strengths/weaknesses
- [`docs/relate-validation.md`](docs/relate-validation.md) — engine validation results

## Rules for contributors (human or agent)

1. **No file over ~500 lines.** Split, don't grow.
2. **Core never imports a backend.** Backend differences live behind
   `GraphStore` caps + per-app query builders.
3. **Apps stay repo-independent**: no relative imports outside the app
   folder; shared code only via `@graph-craft/*` versioned deps.
4. **Verify before claiming done**: `pnpm build` plus, for `cypher.ts`
   changes, the engine validation in `docs/relate-validation.md`.
