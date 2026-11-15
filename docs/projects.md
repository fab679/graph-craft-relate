# Projects — the multi-project model (detailed)

Graph-craft is multi-project: a user keeps many independent graphs, each
with its own database, scenes, drafts, and agent sessions. One project is
open at a time (v0); switching is fast and never loses work. This doc
defines the model; implementation lands in Slice 3 (shared core) and
Slice 4 (per-craft operations).

## Concepts

- **Project**: one graph + its app state. Identity differs per backend
  (below), but the UI and the agent surfaces treat them uniformly.
- **ProjectRef**: `{ id, kind, label, detail? }`. `id` is stable and
  unique per craft; `kind` is `opfs | path | bundle | endpoint | memory`;
  `label` is the human name; `detail` is a one-line subtitle (path,
  URL, store size).
- **Project state** (all scoped by project id): saved scenes /
  perspectives, unsynced drafts (the save pill), view prefs (layout,
  theme overrides, hidden types), per-project MCP tokens. Global prefs
  (theme, accent, panel) stay global.

## Project kinds per craft

| Kind | Relate web | Relate desktop | Dgraph |
|---|---|---|---|
| `opfs` | `opfs:name` durable worker stores (default: `opfs:graph`) | available in-shell for compat | n/a |
| `path` | n/a | project directory (holds `graph/` store + sidecars) | n/a |
| `bundle` | n/a | standalone `.rl` file (opened in place) | n/a |
| `endpoint` | `relate serve` URL (shared server) | same | named Alpha connection (URL + label) |
| `memory` | `:memory:` scratch (this tab) | `:memory:` scratch (this run) | n/a |

Project id derivation: `opfs:<name>` · canonical file path · endpoint
URL normalized (lowercased host, no trailing slash) · `memory`.

## Storage scoping + migration (Slice 3, shared core)

`Storage` gains `scope(projectId): Storage`, prefixing every key with
the project id (`gcr-<projectId>-<key>`). Everything the hooks persist
— `scenes`, `draft-nodes`, `draft-edges`, `draft-nodeedits`,
`draft-edgeedits`, UI prefs — moves behind the scoped storage of the
open project.

Migration (once, on first run after upgrade): existing global keys
(`gcr-scenes`, `gcr-draft-*`, …) move into the default project
(`opfs:graph` for relate web, the auto-created default project on
desktop, the default endpoint for Dgraph). Migration is copy-then-flag,
never delete-then-write; a `migrated-v1` marker prevents re-runs. An
automated storage-migration test covers: legacy keys present → scoped
copies correct → marker set → second run is a no-op.

## `ProjectStore` interface (shared core, per-craft impl)

```ts
interface ProjectStore {
  readonly capabilities: { canCreateLocal: boolean; canImportBundle: boolean;
    canExportBundle: boolean; canDelete: boolean; canRename: boolean };
  list(): Promise<ProjectRef[]>;
  open(id: string): Promise<void>;      // switch runner + schema + scoped state
  create(input: { label: string; seed?: "movies" | "empty" }): Promise<ProjectRef>;
  rename(id: string, label: string): Promise<void>;
  duplicate(id: string, label: string): Promise<ProjectRef>;
  remove(id: string): Promise<void>;
  exportBundle?(id: string): Promise<void>;  // relate: clone → .rl via picker
  importBundle?(): Promise<ProjectRef>;      // relate: clone .rl → project
  info?(id: string): Promise<{ nodes?: number; rels?: number; bytes?: number }>;
}
```

Backend-neutral on purpose: the Dgraph craft implements the same
interface with named endpoints (no `exportBundle`), so the core
project-manager UI is written once. Kept separate from `GraphStore` so
no existing store breaks — `GraphStore` keeps serving the open project.

## Relate operations (Slice 4)

- **Create/open**: native picker (desktop) or name field (web/OPFS).
  Desktop layout: `<label>/` containing `graph/` (the Relate store),
  `files/` (project files kept for later imports), `backups/` (`.rl`
  snapshots), and `project.json` (label, created stamp). Sidecars beside
  the store are tolerated (Slice 0 probe). New projects start empty;
  only the default first-run project seeds the movies sample.
- **Rename/duplicate/delete**: fs ops on desktop (`duplicate` clones the
  store into a fresh project dir — the destination is created by
  `relate clone`, never pre-created; delete closes the sidecar and walks
  the tree bottom-up); OPFS name ops on web (duplicate = new store +
  script replay of an export — acceptable for v0 sizes).
- **Export `.rl`**: `relate clone <project-store> <picked-path>.rl`
  (one-shot sidecar `execute`). **Import `.rl`**: `clone <picked>.rl`
  into a new project dir, then open.
- **Info**: `relate info --database <store> --json` (cold read, no
  lock) for node/rel counts and size in the manager list.
- **Switch**: close sidecar → spawn for new store → `loadSchema()` →
  swap scoped storage → reload scenes/drafts. Drafts are persisted per
  project, so switching never needs a blocking dialog; the save pill
  shows the open project's count.

## Dgraph mapping (Slice 3, thin)

A Dgraph "project" is a named connection: label + Alpha URL (+ auth
later). `list/create/rename/remove` manage the connection list;
`open` switches the endpoint (existing `setTarget` path, minus the
page reload once the core supports hot switching); scenes/drafts scope
by connection id. No bundles, no clone — capabilities report that and
the UI hides those actions.

## UX shape (core, Slice 3)

- Project switcher in the top bar (current label + dirty dot) and a
  Projects dock panel / first-run screen: list with info lines, search
  filter, per-row open/rename/duplicate/export/delete, "+ New project".
- Switching keeps global UI (theme, panel) and swaps everything
  project-scoped, with a status message (`Opened “Movies” · 41 nodes`).
- Toasts (not just the status line) for project and sidecar feedback.
- Agents: `get_canvas_state` reports the open project; `open_project`
  switches it (validated against the registry). Deleting the open project
  is allowed: the store closes its sidecar, switches to another project,
  then removes the folder. The only-project case is refused with a clear
  error. Destructive project calls require the exact label inside the app
  command layer, so a direct bridge client cannot bypass the confirmation.

## System database (owns auth + registry, hidden from users and MCP)

A hidden embedded Relate database holds all system state: local
accounts (PBKDF2 password hashes), login sessions, per-user agent
tokens (30-day expiry), the project registry, and per-project flags.
Desktop reaches it through one-shot `relate query` calls against
`<app-data>/system`; web uses an OPFS worker store. First run migrates
the legacy `localStorage` registry over (once, flagged); UI prefs
(theme, panel) and the current-session pointer stay in `localStorage`.
The system store is never served over MCP and never listed as a
project. Open: scenes/drafts move into the system DB, or into
per-project sidecar files next to `graph/`.

## Sharing (builds on this later)

Portable artifacts per project: `.rl` bundles (data, relate) and
`.graphcraftrelate` files (views, both crafts) — the import/export
already in the Scenes panel. The community gallery (roadmap Phase 2)
publishes these; closed communities scope them. Provenance (who, from
which data, with which agent help) attaches at publish time.
