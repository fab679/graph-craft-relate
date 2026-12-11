# Graph Craft Relate

A local-first graph workbench for **Relate**: search, visualize, model, and edit
property graphs on a live canvas — and let AI agents drive the same canvas
through MCP.

![Graph Craft Relate — See the system. Share the reasoning.](docs/assets/hero-hackathon.png)

## Demo

[Watch the 1:53 demo](https://youtu.be/as_PdjX50Xo)

## Use case

Relate is an embedded graph database, but exploring a graph still needs a UI.
Graph Craft Relate is that UI: it turns a Relate store into an interactive
canvas for investigations, intelligence analysis, knowledge graphs,
code-architecture maps, supply chains, and agent memory.

Analysts can build intelligence graphs with an AI agent, connecting people,
organizations, locations, events, sources, and claims while keeping every
relationship inspectable. The same workflow works for research, due diligence,
and other work where the connections matter as much as the records.

The relationships that matter are the user's own: typed nodes and directed,
property-carrying relationships. The app helps you find them (pattern and term
search), see them (layouts, groups, styles, images), reason about them
(shortest path, centrality, communities), and change them (draft-first edits
with schema review and sync).

Agents are first-class users. The canvas MCP exposes the same projects,
perspectives, search, layouts, analysis, drafts, and bulk import that a person
uses, so an agent can show its work on the canvas instead of only describing it.

## Built for agents

Graph Craft Relate is built for coding agents, not just people. The same canvas
is available through MCP to Claude Code, Codex, Cursor, OpenCode, Muse, Copilot,
Windsurf, and any other stdio MCP host. Agents can search, inspect, run analysis,
and stage changes on the same graph a person is looking at.

Each agent can install the app and wire itself up. Point it at
[`INSTALL_PROMPT.md`](INSTALL_PROMPT.md). The prompt builds the desktop app,
installs the six Graph Craft skills, configures the canvas MCP for every host it
detects, and verifies the connection. Recognized hosts are configured
automatically; any other stdio MCP host can use the same launcher.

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

### Fastest look

To see the canvas without installing the desktop toolchain:

```bash
git clone https://github.com/fab679/graph-craft-relate.git
cd graph-craft-relate
pnpm install
pnpm dev:relate
```

Open `http://localhost:5174` and choose **Load sample**. The browser build runs Relate as WASM. For the committed Relate store, use the desktop build below and import `demo/crime-investigation`.

Build from source is the primary, always-available path. Prebuilt installers
are attached to a release when the release pipeline is available; if a
download is missing, build from source with the steps below.

### Let an agent install it

Point Claude Code, Codex, Cursor, OpenCode, Muse, Copilot, Windsurf, or another
coding agent at this repo and ask it to follow
[`INSTALL_PROMPT.md`](INSTALL_PROMPT.md). It will build the app, install the six
Graph Craft skills, configure the canvas MCP for each host it finds, and verify
that the agent can read and write the live canvas.

### 1. Prerequisites

| Platform | Install |
|---|---|
| All | **Node.js 22+**, **pnpm**, **Rust stable** (`rustup`) |
| Linux | Tauri v2 dependencies: `webkit2gtk-4.1`, GTK 3, appindicator, librsvg (package names vary by distro) |
| Windows | **Visual Studio Build Tools** with the C++ workload, WebView2 (present on Windows 11), and **Git Bash** for `fetch-binaries.sh` |
| macOS | **Xcode Command Line Tools**: `xcode-select --install` |

### 2. Get the code and the Relate sidecar

```bash
git clone https://github.com/fab679/graph-craft-relate.git
cd graph-craft-relate
pnpm install
cd apps/graph-craft-relate
./src-tauri/fetch-binaries.sh   # pinned `relate` binary for your OS/arch
cd ../..
```

`fetch-binaries.sh` downloads the pinned Relate sidecar for Linux, macOS
(Intel/Apple Silicon), or Windows x64. On Windows, run it from Git Bash.

### 3. Run or package the desktop app

```bash
pnpm dev:tauri       # desktop app in development mode
# or build a production bundle for the host OS:
pnpm build:tauri
```

Bundle output:

- Linux: `apps/graph-craft-relate/src-tauri/target/release/bundle/appimage/`,
  `deb/`, `rpm/`
- Windows: `.../bundle/nsis/`
- macOS: `.../bundle/dmg/`

**Linux install (AppImage):**

```bash
chmod +x Graph-Craft-Relate_*.AppImage
./Graph-Craft-Relate_*.AppImage
```

AppImage needs FUSE 2 (`fuse2` on Arch, `libfuse2` on Debian/Ubuntu); use
`--appimage-extract-and-run` where FUSE is unavailable. Install the `.deb` or
`.rpm` with your package manager if you prefer a system package.

**Windows:** run `Graph-Craft-Relate_*_x64-setup.exe` from the NSIS bundle.
The installer bootstraps WebView2 if it is missing. Unsigned beta builds may
show SmartScreen: **More info → Run anyway**, after verifying `SHA256SUMS`.

**macOS:** open the `.dmg` and drag **Graph Craft Relate** into
**Applications**. Unsigned beta builds may need right-click → **Open** the
first time. If quarantined, verify the checksum first, then:
`xattr -dr com.apple.quarantine "/Applications/Graph Craft Relate.app"`.

Cross-building a Windows NSIS installer from Linux (cargo-xwin + NSIS) is
documented in [`docs/release.md`](docs/release.md); macOS bundles must be built
on macOS for signing and notarization.

### 4. First result

Launch the app, create a project, click **Load sample** (or import
`demo/crime-investigation` via **Projects → Import project**), then search for
`(any)-(any)` or a pattern such as `(Person)-[ACTED_IN]->(Movie)`.

The default project folder is `~/Documents/GraphCraftRelate` and can be
changed in **Settings → Default project folder**.

### Browser-only run (optional)

Relate runs as WASM in the browser, with no desktop sidecar:

```bash
pnpm install
pnpm dev:relate                 # http://localhost:5174
```

## Where the data lives

- Default project root: `~/Documents/GraphCraftRelate/<Project>/` (configurable
  in Settings).
- Persistent Relate store: `~/Documents/GraphCraftRelate/<Project>/graph/`.
- Project metadata: `~/Documents/GraphCraftRelate/<Project>/project.json`.
- Portable single-file exports: `<Project>.rl` (Relate single-file mode).
- Committed demo store: [`demo/crime-investigation/graph/`](demo/crime-investigation/graph/)
  — a 29-node / 55-relationship fictional crime-syndicate investigation, with
  project metadata in `demo/crime-investigation/project.json`. Open it with
  **Projects → Import project** and select the `demo/crime-investigation` folder.
- Bundled sample data in this repo: `apps/graph-craft-relate/seed/seed.cypher`
  (and `apps/graph-craft-relate/public/seed.cypher`, the copy the app fetches).
- App settings, updater state, and per-user caches live outside the project
  folders:
  - Linux: `~/.local/share/ai.graphcraft.relate`
  - macOS: `~/Library/Application Support/ai.graphcraft.relate`
  - Windows: `%APPDATA%\ai.graphcraft.relate`
- Apart from the committed demo store, no user graph data is committed to this
  repository; only the Cypher seed scripts, the demo store, and the app source
  live here.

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

## Screens

The canvas is the product: typed nodes, directed relationships, search, groups,
and analysis on one surface.

![Graph canvas with typed nodes, relationship legend, and search](docs/assets/screenshot-canvas.png)

Agents drive the same canvas through MCP — here an agent is proposing a
rollback decision while the human watches the graph.

![Agent working on the canvas through MCP](docs/assets/screenshot-agent-mcp.png)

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

## Sponsors

Graph Craft Relate is independent and local-first. Sponsors keep the app, docs,
agent skills, and MCP surface moving.

[![Sponsor Graph Craft Relate](https://img.shields.io/badge/Sponsor-Graph%20Craft%20Relate-ffdd00?style=for-the-badge&logo=paypal&logoColor=black)](https://www.paypal.com/ncp/payment/C78QGRAHS26S8)

- [Become a sponsor](SPONSORS.md) — one-off or recurring via PayPal.
- [Get listed in this README](https://github.com/fab679/graph-craft-relate/issues/new?template=sponsor.yml) — send the name, link, or logo you want shown.

### Sponsor wall

<!-- Keep this list in sync with SPONSORS.md. -->
| Sponsor | Level |
|---|---|
| _Your name here_ | [Become the first sponsor](https://www.paypal.com/ncp/payment/C78QGRAHS26S8) |

Sponsors are listed only with public information they choose to share. No
influence over data handling, security, or privacy is for sale.

## Rules for contributors (human or agent)

1. **No file over ~500 lines.** Split, don't grow.
2. **Core never imports a backend.** Backend differences live behind
   `GraphStore` caps + per-app query builders.
3. **Apps stay repo-independent**: no relative imports outside the app
   folder; shared code only via `@graph-craft/*` versioned deps.
4. **Verify before claiming done**: `pnpm build` plus, for `cypher.ts`
   changes, the engine validation in `docs/relate-validation.md`.
