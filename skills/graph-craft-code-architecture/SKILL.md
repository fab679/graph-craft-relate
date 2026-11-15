---
name: graph-craft-code-architecture
description: Map a codebase into a Graph Craft canvas so coding agents and humans can see architecture, packages, libraries, modules, files, services, databases, dependencies, and where each is used. Use for onboarding, architecture reviews, dependency/hotspot analysis, impact analysis, and transparent agent work logs.
---

# Graph Craft Code Architecture

Turn a codebase into a **visible architecture graph** on the live canvas. The
human and the agent share the same graph; the graph is the source of truth for
"what depends on what, where, and why."

This is a companion to `graph-craft-canvas` (tool mechanics) and
`graph-craft-collaboration` (shared-canvas etiquette).

## One graph per concern

Create a **new project** for each architecture graph:

- `Architecture — <repo>` for one repository.
- `Architecture — <org>` for a multi-repo platform.
- `Architecture — <service>` for one service.

Never mix architecture with datasets, memories, or a different repo. Use
`create_project` (desktop asks the human for a folder) or `open_project` on an
existing architecture project. Save perspectives for each view.

## Schema

### Node types

| Type | Use |
|---|---|
| `Repository` | One repo / monorepo. |
| `Package` | Workspace package, crate, Python package, Go module. |
| `Module` | Source module/namespace. |
| `File` | Source/config file. |
| `Service` | Runtime service/process (API, worker, sidecar). |
| `API` | HTTP/GraphQL/RPC endpoint or interface. |
| `Database` | Store (Postgres, Relate, SQLite, Redis, object store). |
| `Library` | External dependency (npm, PyPI, crates.io, Go module). |
| `Test` | Test suite/spec. |
| `Config` | Build/deploy/runtime config. |
| `Agent` | Coding agent/session that changed or mapped the code. |
| `Task` | Unit of agent/human work. |
| `Decision` | Architecture decision/ADR. |
| `Risk` | Hotspot, cycle, security/maintenance risk. |

### Relationship types

`CONTAINS`, `IMPORTS`, `DEPENDS_ON`, `USES`, `CALLS`, `EXPOSES`, `READS`,
`WRITES`, `CONFIGURES`, `TESTS`, `OWNED_BY`, `LOCATED_IN`, `IMPLEMENTS`,
`GENERATED_BY`, `RELATES_TO`, `SUPERSEDES`.

### Properties

- `path` — repo-relative file/dir path.
- `language` — ts, js, py, rs, go, java, sql, yaml, …
- `version` — package/library version.
- `kind` — runtime/dev/peer/build, or service/db/api.
- `purpose` — one-line role.
- `owner` — team/person (if known).
- `status` — active/deprecated/experimental.
- `where` — file:line or call site for `IMPORTS`/`USES`.
- `confidence` — 0–1 for inferred edges.
- `source` — manifest/import scan/manual/agent.
- `notes` — concise evidence.
- `lastSeen` — ISO date of the last scan.

## Workflow

1. **Open/create the architecture project.**
   `list_projects` → `open_project` or `create_project`. Save a perspective
   `Architecture — baseline` before changing anything.
2. **Scan the repo (read-only).**
   Inventory manifests, workspace layout, imports, services, DBs, APIs, and
   tests. See `references/scanning.md`.
3. **Plan the graph.**
   Pick node/relationship types, names, and evidence. Keep it scoped: map the
   architecture, not every line of code.
4. **Stage nodes and edges.**
   `create_node` ×N (keep temp ids) → `create_edge` ×M → `get_drafts` →
   `sync_drafts({applySchema:true})` after the human approves schema changes.
   Use `remap` for real ids.
5. **Style and lay out.**
   `set_style` per type (colors/icons/captions; use canvas icon names such as
   `package`, `document`, `server`, `database`, `cloud`, `lock`, `code`,
   `terminal`, `network`, `hub`, `target`, `alert`, `shield`), then
   `apply_layout` (`tree`/`treeH` for hierarchy, `cluster` for packages,
   `atlas`/`force` for dependency webs) → `fit`.
6. **Show the views.**
   Save perspectives: `Architecture`, `Dependencies`, `Libraries`,
   `Hotspots`, `Agent work`. Use `run_algorithm` (`degree`, `betweenness`,
   `communities`, `cycles`, `bridges`) to reveal hubs, cycles, and cut points.
7. **Keep it current.**
   On code changes, re-read (`get_scene`/`get_node`/`get_history`), stage
   updates (`update_node`, `create_edge`), and sync. Never rebuild from
   scratch when an incremental update is enough.

## Mapping hints

- **Monorepo:** `Repository CONTAINS Package`, `Package CONTAINS Module/File`,
   `Package IMPORTS Package`, `Package DEPENDS_ON Library`.
- **Imports:** one `IMPORTS` edge per resolved module/package, with `where`
  (file:line) and `kind` (runtime/dev/peer).
- **Libraries:** one `Library` node per external package, `version`, license,
  and `USES`/`DEPENDS_ON` from the consuming package. Group by ecosystem.
- **Services:** `Service EXPOSES API`, `Service READS/WRITES Database`,
   `Service DEPENDS_ON Library`, `Service CONFIGURES Config`.
- **Files:** add `File` nodes only where they carry architecture (entrypoints,
   boundaries, configs, migrations, critical modules); don't map every file.
- **Ownership:** `OWNED_BY` team/person nodes if the repo declares owners.
- **Risks:** `Risk` nodes for cycles, deprecated libraries, duplicated
  responsibilities, missing tests; link with `RELATES_TO`.

## Transparency: agent work as part of the graph

When you change code or map a repo, record it:

- `Agent` node: name/model/session, `Task` node: what you did, `Decision`
  node: why, `Risk` node: what to watch.
- `GENERATED_BY` from files/decisions to the agent/task; `RELATES_TO` to the
  affected packages.
- `set_status` before/after; `navigate` to the architecture canvas so the human
  sees the change; `save_perspective` for a checkpoint.

This is how the human sees agent activity without reading a transcript.

## Human edits

The human can edit the graph on the canvas (rename, restyle, add/remove
nodes, move things, annotate). Before acting:

- `get_canvas_state` (rev/dirty/board), `get_selection`, `get_node`,
  `get_scene`, `get_drafts`, `get_history`.
- Use `base_rev` on writes; on `dirty_board`, re-base on the returned patch.
- Re-read the node/edge before updating; don't overwrite human edits.
- If a human edit conflicts with the code scan, ask which is authoritative and
  record the decision.

## Safety

- Never put secrets, tokens, credentials, private URLs, or customer data in
  the architecture graph. Redact paths if needed.
- Confirm before deleting nodes/edges/projects; destructive tools need exact
  labels/captions.
- Use a new project per repo/dataset; don't mix concerns.
- `--scope read` for observer agents; editors are explicit.

## References

- [`references/architecture-schema.md`](references/architecture-schema.md) — full schema, props, examples.
- [`references/scanning.md`](references/scanning.md) — inventory recipes per ecosystem.
- [`references/examples.md`](references/examples.md) — prompts and call traces.
