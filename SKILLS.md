# Graph Craft skills

Installable agent skills for **Graph Craft Relate** — a live, search-first
graph workbench with a canvas MCP and a Relate database MCP.

The pack is laid out for the [`skills`](https://www.npmjs.com/package/skills)
CLI: each skill lives in `skills/<name>/` with a `SKILL.md` and optional
`references/` that travel with it.

## Install

**npm package (recommended):**

```bash
npx graph-craft-relate-skills
# or: npm install -g graph-craft-relate-skills && graph-craft-relate-skills
```

It installs the six skills into `~/.agents/skills`, links them into Claude
Code, Cursor, opencode, Copilot, Codex, and the generic agent directory, and
(0.1.2+) writes the canvas MCP launcher at `~/.agents/bin/graph-craft-canvas-mcp.mjs`
and configures detected agent hosts. `--no-mcp` installs only the skills.
Muse: `muse skills install ~/.agents/skills/<skill> --scope user`.

**Skills CLI / GitHub source:**

```bash
# Global, all detected agents
npx skills add <owner/repo> -g

# Project scope
npx skills add <owner/repo>

# One agent
npx skills add <owner/repo> --agent claude-code
npx skills add <owner/repo> --agent cursor
npx skills add <owner/repo> --agent codex
npx skills add <owner/repo> --agent windsurf
npx skills add <owner/repo> --agent opencode
npx skills add <owner/repo> --agent copilot

# Muse uses its own skill installer:
muse skills install skills/graph-craft-canvas --scope user

# One skill from this multi-skill repo
npx skills add <owner/repo> --skill graph-craft-canvas
npx skills add <owner/repo> --skill graph-craft-mcp-setup

# Discover / inspect / remove / update
npx skills find graph-craft
npx skills list
npx skills remove graph-craft-canvas -g
npx skills update -g
```

`<owner/repo>` is the GitHub repository that contains this `skills/` folder.
Local checkout (this machine):

```bash
./scripts/install-graph-craft-skills.sh
```

The script first tries `npx skills add . -g -a '*' -y`; if the CLI cannot
resolve a local package, it installs the skills into `~/.agents/skills` and
links them into the Claude Code, Cursor, and generic agent skill directories.
It is idempotent.

## Skills

### `graph-craft-canvas`

Drive the live canvas, projects, perspectives, analysis, and staged data
writes through the canvas MCP.

Covers:

- first calls and board/project discovery;
- selecting, focusing, fitting, camera, layouts, filters, styles, groups;
- reading scenes/nodes/positions/schema;
- live algorithm state: run, read, path ends, result groups, cancel/clear;
- perspectives: save/list/open/export/import/notes/delete;
- draft-first node/edge writes, sync with explicit schema approval, discard,
  confirmed deletes, temp-id remap;
- display actions (`navigate`, `set_panel`, `set_status`, inspector);
- exports (PNG/SVG/perspective);
- safety: `base_rev`/`dirty_board`, confirmations, read scope, limits;
- typed errors and troubleshooting;
- recipes and example prompts.

References:

- `references/mcp-setup.md`
- `references/tool-reference.md` (81 tools)
- `references/workflows.md`
- `references/agent-reliability.md` (state/revision discipline, temp ids,
  scale, timeouts, recovery, naming, call shapes, icons)
- `references/data-and-drafts.md`
- `references/analysis.md`
- `references/projects-and-perspectives.md`
- `references/errors-and-troubleshooting.md`
- `references/examples.md`

### `graph-craft-code-architecture`

Map a codebase into a canvas: repositories, packages, modules, files,
services, APIs, databases, external libraries, imports/dependencies, and where
each is used. Coding agents record `Agent`/`Task`/`Decision` nodes so their work
is visible; humans can review, edit, and ask about the architecture.

References: `references/architecture-schema.md`, `references/scanning.md`,
`references/examples.md`.

### `graph-craft-agent-memory`

Use the canvas as a transparent, editable memory graph: user preferences,
durable facts, decisions, tasks, sessions, sources, confidence, sensitivity,
conflicts, and retention. Memory is visible and editable, not hidden prompt
state. Consent/privacy rules are built in.

References: `references/memory-schema.md`, `references/memory-workflows.md`,
`references/privacy.md`.

### `graph-craft-data-modeling`

Turn a dataset into a graph model: profile it, propose entities/relationships/
attributes on the canvas, ask the user to approve or edit, then import/replace
with the approved model. Reconcile user edits made on the canvas; never
overwrite without consent. Includes Neo4j/Aura import through the app's
**Projects → Import from Neo4j** portal and the `import_neo4j` MCP tool
(`relate pull` over the HTTP Query API v2), with query presets, credential
rules, and limitations.

References: `references/model-schema.md`, `references/import-workflow.md`,
`references/reconciliation.md`, `references/neo4j-import.md`.

### `graph-craft-collaboration`

Shared human/agent canvas etiquette: read the user's focused node/selection,
answer questions about it, show results, detect user edits via revisions/
drafts/history, separate concerns into projects, and keep agent activity
transparent.

References: `references/focus-and-questions.md`,
`references/edit-detection.md`, `references/project-conventions.md`.

### `graph-craft-mcp-setup`

User-facing setup for both MCP surfaces.

Covers:

- building and running the canvas MCP server;
- finding the app bridge file and app id;
- Claude Code, Cursor, Codex, Windsurf, and generic stdio host configs;
- read-only scope;
- the Relate database MCP endpoint/credential;
- verification and multi-agent setup;
- security and troubleshooting.

References:

- `references/agent-hosts.md`
- `references/troubleshooting.md`

## Folder organization

```
skills/
  graph-craft-canvas/
    SKILL.md
    references/
      mcp-setup.md
      tool-reference.md
      workflows.md
      agent-reliability.md
      data-and-drafts.md
      analysis.md
      projects-and-perspectives.md
      errors-and-troubleshooting.md
      examples.md
  graph-craft-code-architecture/
    SKILL.md
    references/
      architecture-schema.md
      scanning.md
      examples.md
  graph-craft-agent-memory/
    SKILL.md
    references/
      memory-schema.md
      memory-workflows.md
      privacy.md
  graph-craft-data-modeling/
    SKILL.md
    references/
      model-schema.md
      import-workflow.md
      reconciliation.md
      neo4j-import.md
  graph-craft-collaboration/
    SKILL.md
    references/
      focus-and-questions.md
      edit-detection.md
      project-conventions.md
  graph-craft-mcp-setup/
    SKILL.md
    references/
      agent-hosts.md
      troubleshooting.md
scripts/
  install-graph-craft-skills.sh
SKILLS.md                  # this index
```

Each skill is self-contained: its `references/` are relative to its own
folder and are copied by the `skills` CLI. Keep new references inside the
skill they belong to; do not link outside the skill folder.

## Shared conventions across the family

- **One graph per concern:** a new repo/dataset/memory scope/topic gets a new
  project. Never mix architecture, memory, and datasets.
- **Approval before data changes:** display models/previews on the canvas,
  ask the user to approve/edit, then import/replace. Never overwrite user data.
- **Transparency:** record agent `Task`/`Decision`/`Session` nodes, use
  `set_status`, navigate to the board, and save perspectives.
- **State first, then act:** `get_canvas_state` → `get_scene`/`get_schema`/
  `get_drafts` before writing; reuse existing types/nodes so retries are
  idempotent.
- **User edits are authoritative:** re-read the canvas (`get_canvas_state`,
  `get_scene`, `get_node`, `get_drafts`, `get_history`), use `base_rev`, and
  handle `dirty_board` by re-basing on the returned patch.
- **Temp ids are temporary:** use `remap` or re-read after `sync_drafts`; scene
  history is cleared by sync.
- **Scene ≠ database:** `get_scene` is the current view; `get_project` info is
  DB counts; `add_to_scene`/`remove_from_scene`/`keep_only` only change display
  (`keep_only` clears everything except the given ids or current selection).
- **Multi-label nodes:** `labels[]` keeps every label; `cat` is the most
  specific (least frequent) label, so a common shared label does not take
  color/legend preference. Style by `cat`. Schema edges expand every endpoint
  label, so pattern search sees relationships for the specific category.
- **Timeouts may mean applied:** re-read state before retrying a create/sync;
  poll `get_analysis` for long runs.
- **Large graphs:** the scene is capped at ~1000 nodes; the database can hold
  more. Use counts, small search limits, paginated `get_scene`, `get_focus`,
  and analysis summaries — never dump the database into context.
- **Don't guess signatures:** inspect the host's tool schema or
  `graph-craft-canvas/references/tool-reference.md`; `set_style` is per type,
  not a bulk object.
- **Focus/questions:** read the user's selected/focused node and answer from
  its props/neighbours/analysis; show the result on the canvas.
- **Per-graph questions:** the canvas MCP reads the open project. Use
  `list_projects`/`get_project` for counts, `open_project` (with consent) for
  schema/scene/analysis, and the DB MCP for arbitrary Cypher. State the project
  in every answer; never mix graphs.
- **Privacy:** consent before storing personal data; never store secrets.

## Requirements

- Graph Craft Relate running and logged in.
- Node.js 22+.
- The canvas MCP built:
  `npm --workspace packages/canvas-mcp run build`.
- A project open for canvas tools.

## Quick verification

```bash
npm --workspace packages/canvas-mcp run build
node packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
```

In the agent: `get_canvas_state`, `list_projects`, `get_scene`,
`get_schema`, `get_algorithm_catalog`, then
`set_status({message:"MCP connected"})`.

## Conventions

- Canvas tools require the canvas board; project tools work everywhere.
- `navigate` works from any board.
- Destructive tools require exact labels/names or `confirm: true`.
- `--scope read` hides all write tools.
- `base_rev` + `dirty_board` protect human edits.
- The system database is never exposed over MCP.

## Versioning

- Skills are versioned with the repo.
- Update with `npx skills update -g` after pulling a new checkout.
- Rebuild the canvas MCP after updating the server; restart agent hosts so
  they respawn the stdio server.
