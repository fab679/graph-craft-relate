# Roadmap

Relate first. Each phase ships in `graph-craft-relate`, then ports to
`graph-craft` through the shared core wherever the backend allows.

## Phase 0 — Foundation (this preparation)

- [x] Monorepo split: `@graph-craft/canvas`, `@graph-craft/core`, two apps
- [x] Every file ≤ ~500 lines; `README.md` + `TODO.md` per folder
- [x] Relate store (WASM + OPFS + HTTP drivers), validated against the engine
- [x] Dgraph store at exact feature parity with the original app
- [x] Both apps build; docs + per-app `AGENTS.md`
- [ ] Extract each app into its own GitHub repository (`docs/repo-split.md`)
- [ ] Publish `@graph-craft/canvas` + `@graph-craft/core` (npm)

## Phase 1 — graph-craft-relate v1 (priority)

Implementation runs as Slices 0–6 (`docs/desktop-port.md` milestones;
per-folder `TODO.md` files name their slice):

- Slice 0: verify open Relate items (`serve`/`clone`/`info` behavior,
  `elementId` stability, `SHOW INDEXES` + `point()` wire shapes,
  store-dir sidecar tolerance)
- Slices 1–2: Tauri scaffold + `relate serve` sidecar driver
  (Slice 1–2 double as Phase 3's relate milestones)
- Slices 3–4: multi-project core + project operations, `.rl`
  import/export (movies default sample; created projects stay empty)
- Slice 5: canvas MCP server + database MCP adoption + agent setup
  (`relate skill install` + our canvas skill)
- Slice 6: updater config, CI matrix, split-script update, parity check
  (done; live parity run needs a display)
- Polish after the slices: loading/empty/error states, first-run tour,
  keyboard audit

## Phase 2 — Sharing + communities

- System database first: hidden embedded Relate for auth, system
  metadata, and the project registry (replaces `localStorage`)
- Perspective format v1 (scene + layout + groups + styles + overlays) with
  import/export files
- Community gallery: publish, search, one-click import
- Closed communities: create, invite members, roles (reader/editor)
- Agent attribution on perspectives (which agent helped, replayable steps)

## Phase 3 — Desktop (Tauri)

Relate desktop ships inside Phase 1 (Slices 1–2, 4, 6); the Dgraph shell
copies the pattern afterwards:

- [x] Relate `src-tauri/` scaffold + sidecar driver (Slices 1–2)
- [x] Real-file projects (`.rl` open/save, no OPFS sandbox) (Slice 4)
- [x] Native file associations (`.rl`, perspective files), file picker (Slice 4; drag-drop Later)
- [x] CI builds for macOS / Windows / Linux; offline-first (Slice 6)
- [ ] Dgraph `src-tauri/` shell copied from the relate pattern (Slice 6+)

## Phase 4 — Parity + scale

- Port canvas MCP + sharing to graph-craft (Dgraph MCP server)
- Performance pass: 100k-node scenes, worker layouts, progressive hydration
- Vector/graph-RAG views over Relate vector indexes; Dgraph vector parity
- Plugin API for custom panels and layouts
