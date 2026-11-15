# Desktop plan (Tauri v2) — detailed

Both crafts ship as **desktop apps** via [Tauri v2](https://v2.tauri.app/):
the existing web apps (same UI, same features) wrapped in a native shell
with real filesystem access and a bundled database sidecar. No Rust port,
no second codebase — the web bundle is the desktop bundle.

Decision history: a full GPUI + Rust port (`apps/graph-craft-desktop/`)
was prototyped and then removed — a second UI codebase duplicated every
feature for too little gain. Tauri reuses the shipped web apps directly.

This doc is the detailed build reference. Shipped order is Relate first;
the Dgraph craft copies the scaffold pattern (see *Dgraph craft* below).

## Architecture

```
┌─ Desktop app (Tauri shell, per craft) ─────────────────────────────┐
│                                                                     │
│  ┌─ Webview ─────────────────────────────────────────────────────┐ │
│  │  The shipped web bundle, unchanged:                          │ │
│  │   React UI + @graph-craft/core + @graph-craft/canvas         │ │
│  │   window.__graphCraftCommands  (canvas command registry)     │ │
│  │   SidecarRunner (desktop CypherRunner → loopback HTTP)       │ │
│  │   canvas-MCP poller (executes queued agent commands)         │ │
│  └───────┬───────────────────────────────┬───────────────────────┘ │
│          │ invoke (commands, dialog, fs) │ HTTP :<free> (Cypher)   │
│  ┌───────▼───────────────┐   ┌───────────▼───────────────────────┐ │
│  │ Rust core (thin)      │   │ Sidecar: `relate serve`           │ │
│  │  command queue +      │   │  --database <project path>        │ │
│  │  patch snapshot for   │   │  --http <free> --mcp <free>       │ │
│  │  canvas MCP; file     │   │  one process, one store           │ │
│  │  association intake   │   │  loopback-only + startup token    │ │
│  └───────┬───────────────┘   └───────────┬───────────────────────┘ │
└──────────┼───────────────────────────────┼─────────────────────────┘
           │ stdio                         │ streamable HTTP (MCP)
┌──────────▼───────────────┐   ┌───────────▼───────────────────────┐
│ canvas-mcp server        │   │ agent host (Claude Code, Cursor…) │
│ (our TS stdio package;   │   │  DB tools: read_cypher /          │
│  canvas tools only)      │   │  write_cypher / get_schema        │
└──────────────────────────┘   └───────────────────────────────────┘
```

Data-plane rule: the webview never touches project files directly. All
database I/O goes through the sidecar's HTTP API; all file picking goes
through the dialog plugin; project metadata/import/export goes through
sidecar one-shot commands (`info`, `clone`). The Rust core stays thin:
process lifecycle, a loopback command bridge for canvas MCP, and
file-association intake.

## Why a sidecar (not WASM in the webview)

`@relate/relate-wasm` 1.0.1 opens only `:memory:` and `opfs://name`
(verified in `node_modules/@relate/relate-wasm/relate.d.ts` + README) —
it cannot open real files, so it cannot deliver `.rl` projects, shared
folders, or the native database MCP. The sidecar fixes all three at once:

- **Real files.** `relate serve --database <path>` opens a directory
  store or a `.rl` bundle (`--database PATH` accepts a store directory,
  a `.rl` bundle, or `:memory:` — Relate CLI reference).
- **Zero new query code.** The app's existing `HttpRunner` (HTTP Query
  API v2) talks to the sidecar unchanged; only the base URL + token are
  new. `CypherRunner` is untouched.
- **Free database MCP.** The sidecar's `--mcp` port serves Relate's
  native MCP (`read_cypher` / `write_cypher` / `get_schema`) to the
  user's agents — no code from us beyond showing the endpoint + setup.
- **Free import/export.** `relate clone SOURCE DEST` converts either
  direction between directory stores and `.rl` bundles (a path ending
  in `.rl` is a bundle; the source is opened read-only and never
  written). `relate info --database PATH --json` cold-reads store
  metadata for the project manager without locking the store.

One sidecar per open project (Relate is one-process-one-store). v0 opens
one project at a time; switching kills the old child and spawns the new
one. Ports are free loopback ports picked at spawn time, never fixed
defaults, so a dev `relate serve` and the desktop app never collide.

## What lives where

- `apps/graph-craft-relate/src-tauri/` — Relate shell: `tauri.conf.json`,
  `Cargo.toml`, `src/main.rs`, `capabilities/`, `binaries/` (fetched,
  git-ignored Relate binaries per target triple), `icons/`.
- `apps/graph-craft/src-tauri/` — Dgraph shell later; copies the pattern.
- `apps/graph-craft-relate/src/store/drivers/sidecar.ts` — the desktop
  `CypherRunner` (web code, ships in the bundle, dormant in browsers).
- `apps/graph-craft-relate/src-tauri/README.md` + `TODO.md` — shell docs.
- `packages/canvas-mcp/` — the canvas MCP stdio server (shared, both
  crafts; see `docs/mcp-plan.md`).

Repo-split rule: everything desktop lives **inside the app folder**, so
`scripts/split-repos.sh` carries it into the per-craft repos untouched.

## Tauri plugins (v2, first-party)

| Plugin (npm / crate) | Used for |
|---|---|
| `@tauri-apps/plugin-shell` / `tauri-plugin-shell` | sidecar spawn (`Command.sidecar('binaries/relate')`), one-shot `clone`/`info` |
| `@tauri-apps/plugin-dialog` / `tauri-plugin-dialog` | native open/save pickers (projects, `.rl`, perspectives, CSV) |
| `@tauri-apps/plugin-fs` / `tauri-plugin-fs` | project sidecar files (meta, seed staging), drag-drop intake |
| `@tauri-apps/plugin-deep-link` / `tauri-plugin-deep-link` | `getCurrent` + `onOpenUrl`: double-clicked `.rl` / `.graphcraftrelate` |
| `@tauri-apps/plugin-single-instance` / `tauri-plugin-single-instance` | second launch forwards its file args to the running app |
| `@tauri-apps/plugin-opener` / `tauri-plugin-opener` | open export folder / help links in the OS |
| `@tauri-apps/plugin-updater` / `tauri-plugin-updater` | signed auto-updates (config now, feed + keys are user-owned) |

Sidecar mechanics (Tauri v2): list the binary in
`bundle.externalBin`, ship one file per target triple
(`binaries/relate-<target-triple>`), allow `shell:allow-spawn` /
`shell:allow-execute` with `sidecar: true` and `"args": true` in
capabilities, and spawn from JS with `Command.sidecar('binaries/relate')`.
Open argv (not an enumerated list) is correct here: the plugin treats a
list scope as one positional template, and our sidecar takes several
subcommand shapes (`serve`, `query`, `clone`, `info`); the boundary that
matters is that only our pinned binary spawns, directly, with no shell.
A `fetch-binaries.sh` script downloads the pinned Relate release per
platform with SHA256 verification (same pattern as the app's
`Dockerfile`); CI runs it before `tauri build`.

## Projects on desktop

Full model: `docs/projects.md`. Desktop summary:

- A **project** is a directory (containing the `graph/` Relate store
  plus app sidecars) or a standalone `.rl` bundle. First-run offers the
  movies sample as the seed.
- Project id = canonical path. Scenes, drafts, and view prefs live in
  the app-data dir keyed by project id — never globals — so switching
  projects never leaks unsynced work.
- Operations: create / open (picker) / rename / duplicate / delete /
  export `.rl` (`clone`) / import `.rl` (`clone`) / show in folder.
  Dirty drafts are per-project and persisted, so switching is always
  safe; the save pill is per-project too.
- Switching = `SidecarRunner.close()` + spawn for the new path +
  `loadSchema()` + load that project's scenes/drafts. No page reload.
- File associations: `.rl` opens as a project (bundle or clone-import
  choice when the source is read-only media); `.graphcraftrelate`
  (legacy `.perspective.json` still opens) imports into the current
  project (replace/merge, reusing the Scene v3 importer, snapshot-aware).
  Single-instance forwards files opened while running.

## Databases

- **Relate**: sidecar `relate serve` as above. The web targets
  (`:memory:`, `opfs:name`, remote `http(s)://`) keep working inside
  the shell for dev and shared-server use; the default desktop target
  is the open project's sidecar. Optional later: expose Bolt for
  neo4j-browser alongside the app.
- **Dgraph** (later shell): HTTP to a local or remote Alpha, same as
  the web craft (Settings → endpoint). No sidecar — Dgraph has no
  single-file embedded mode. Desktop value there is the native shell,
  file associations for perspectives, and the shared canvas MCP.

## Canvas + database MCP on desktop

- **Database MCP**: the sidecar's `--mcp` port (streamable HTTP,
  loopback + token). The app's Agents panel shows the endpoint, the
  token handling, and the `relate skill install` pointer. Safe-mode
  defaults documented in `docs/mcp-plan.md`.
- **Canvas MCP**: `packages/canvas-mcp` stdio server → Rust loopback
  bridge → frontend poller → `window.__graphCraftCommands` (the same
  registry the human's clicks use, so human and agent can never
  diverge). Full protocol in `docs/mcp-plan.md`.

## Updater, signing, CI

- Updater plugin configured from day one; signatures are mandatory and
  cannot be disabled. Keypair generation, the release feed URL, and
  secret storage are **user-owned steps** documented in the shell
  README — no keys in the repo, no fake feed.
- Bundle ids (defaults, user can rename): `ai.graphcraft.relate` and
  `ai.graphcraft.app`. Icons generated from `public/favicon.svg` via
  `tauri icon` into `src-tauri/icons/`.
- CI matrix: `tauri build` on macOS / Windows / Linux after
  `fetch-binaries.sh`; artifacts per platform. Linux needs the usual
  webkit2gtk system deps in the runner image.

## Dev workflow

```bash
cd apps/graph-craft-relate
npm install
./src-tauri/fetch-binaries.sh        # pinned relate binary for this host
npm run dev:tauri                    # webview + sidecar, hot reload
npm run build:tauri                  # desktop bundle
```

`npm run dev` / `npm run build` (pure web) keep working untouched —
the shell is additive.

## Parity checklist (Slice 6 — run on the built shell, needs a display)

Web baseline first (`npm run build`, both apps), then in the desktop app:

- [ ] Launch with no project: lands on the Projects page (fresh) or the
      last project; Explorer chip navigates both ways
- [ ] Create a dir project from each gallery sample; reopen after quit
      (WAL recovery intact, scenes + drafts restored)
- [ ] `.rl` double-click opens the bundle; perspective file double-click
      imports (replace); second launch forwards to the running app
- [ ] Export `.rl`, delete the project, re-import: graph identical
- [ ] Deep links (`?search=&run=`, `?ids=`, `?scene=`), PNG/SVG export,
      map tiles, theme/accent switch
- [ ] Agents panel: canvas `select`/`apply_layout`/`export_svg` round-trip
      via stdio; DB `read_cypher` via the sidecar MCP
- [ ] Dirty-board: agent command with a stale `base_rev` fails instead of
      merging; human selection untouched
- [ ] Updater config present but inert (no feed/keys until the user adds them)
- [ ] MD/tablet widths (768px, 1024px): dock wraps to two centered rows,
      search owns the full top row, legend sits bottom-left, inspector and
      tool chip clear the dock; Projects/Data/Auth stack (ledger below
      960px); canvas pans + pinch-zooms, DPR-capped resize stays sharp

## Milestones

- [x] Slice 0 spikes: `serve` token capture, `clone` round-trip,
  `info --json` shape, store-dir sidecar tolerance, `elementId`
  stability verdict
- [x] `src-tauri/` scaffold (config, capabilities, plugins, icons,
  fetch script, npm scripts, shell README/TODO)
- [x] `SidecarRunner` + desktop target wiring + status UI
- [x] Multi-project core (`ProjectRef`, scoped storage, migration)
  + Projects page
- [x] Project operations (picker CRUD, `.rl` clone in/out, file
  associations, samples rule: movies default, created empty)
- [x] Canvas MCP server + Rust bridge + frontend poller + Agents
  panel + agent setup docs
- [x] Updater config (inert until keys), CI matrix, split-script update;
  live parity check above needs a display

## Decision log

- Sidecar over WASM-in-webview: real files + native MCP + zero new
  query code (see *Why a sidecar*).
- Poll bridge over an embedded socket server: no extra Rust HTTP
  dependencies, all execution stays in the UI thread through the
  existing command registry; revisit if latency proves a problem.
- One project open at a time (v0): matches one-process-one-store and
  keeps the lifecycle trivial; multi-window is a later phase.
- Per-project persisted drafts (not switch-blocking dialogs): drafts
  already persist — scoping them per project makes switching safe by
  construction.
