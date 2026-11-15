# graph-craft-relate TODO

Phases are the desktop + multi-project implementation slices — every item
names its slice. Milestones: root `docs/desktop-port.md`; project model:
`docs/projects.md`; agent surfaces: `docs/mcp-plan.md`.

## Slice 0 — verification spikes (done; see `docs/relate-validation.md`)

- [x] Validate every store query against `@relate/relate-wasm` (27/27 green)
- [x] `serve` startup: token line + `<dir>.auth-token` (0600, reused),
      loopback default, `--database/--http/--mcp/--auth/--safe` on 1.0.1
- [x] `clone` dir ⇄ `.rl` round-trip (41/58 preserved) + `info --json` shape
- [x] Store-dir sidecar tolerance (extra files ignored by open and `clone`)
- [x] `elementId` stable across restarts (seeded store, hash-identical)
- [x] `SHOW INDEXES` shape on `relate serve` HTTP (matches tolerant parser)
- [x] Native `point()` values + wire shape (`{crs,latitude,longitude,srid}`)

## Slice 1 — Tauri scaffold (done: .deb/.rpm/.AppImage bundle with sidecar)

- [x] `src-tauri/` (config, capabilities, plugins, icons, `fetch-binaries.sh`,
      `dev:tauri`/`build:tauri` scripts) + shell README/TODO

## Slice 2 — sidecar driver (done; live smoke joins the Slice 6 parity check)

- [x] `SidecarRunner` (spawn/kill, token, free ports) + desktop target wiring
- [x] Sidecar status + DB MCP endpoint in Settings; health/reconnect UX

## Slice 3 — multi-project core (done; UI is the standalone Projects page)

- [x] Relate `ProjectStore`: OPFS names + desktop paths + `.rl` (core UI in
      `packages/app-core`; endpoint variant lands in the Dgraph craft)

## Slice 4 — project operations + files (done; shell-live parts join Slice 6 parity)

- [x] Picker CRUD (create/open/rename/duplicate/delete), `.rl` clone in/out
- [x] File associations (`.rl`, `.graphcraftrelate` + legacy `.perspective.json`) + single-instance intake
- [x] Samples: movies default for first run, created projects empty; LOAD CSV flag + recipe (library/solar held as future gallery)

## Follow-ups (done)

- [x] System DB + local accounts (create/login, Cobalt auth page, registry migrated off localStorage)
- [x] Authenticated MCP: login-bound agent tokens (30-day expiry), system DB hidden from MCP
- [x] Per-project data folders (`graph/`, `files/`, `backups/`, `project.json`) + Data view + embedded-DB manager (info, backup, restore, wipe)
- [x] MCP project tools: list/open/create/rename/duplicate/delete (delete needs exact-label confirm)
- [x] Canvas visibility for agents: board presence, scene inventory, viewport ids, heartbeat counts
- [x] Reload-free project switching (event + remount, keeps MCP results alive)

## Slice 5 — canvas MCP + agents (done; shell-live e2e joins Slice 6 parity)

- [x] Canvas MCP server v0 (selection, camera, layouts, export) + Rust bridge
      + frontend poller through `window.__graphCraftCommands`
- [x] Analysis + groups + styling tools; live patch stream (dirty-board protocol)
- [x] Agent setup docs: Relate skill + canvas skill + safe-mode defaults

## Canvas MCP expansion (done; e2e 31/31 against the live shell)

- [x] 80-tool surface: selection/camera/filters/settings/schema, groups CRUD,
      live analysis state (`run_algorithm` returns settled state; `get_analysis`
      exposes overlay/stats/limitations/groups), path ends, save result groups
- [x] Perspectives CRUD + export/import; explicit save names
- [x] Draft-first data writes (`create_node`, `update_node`, `create_edge`),
      `sync_drafts` with explicit schema approval, discard, confirmed deletes
- [x] Scene display: `load_sample`, `run_search`, add/remove scene nodes,
      inspector open/close, undo/redo, positions/move/zoom/pan
- [x] Typed error envelopes, `--scope read`, tool annotations, result limits
- [x] Project deletion: switch-away for the open project, recursive removal,
      sidecar PID termination + stale-PID cleanup, registry reload on list
- [x] Fixed duplicate/import clone (pre-created destination), stale
      `select`/`focus`/`fit`, `create_group`/`save_perspective` args, poller
      overlap, hidden-window stalls, base_rev inputs, bridge timeouts/401 retry
- [x] Tests: `packages/canvas-mcp` protocol suite (fake bridge), Rust bridge
      tests, live stdio e2e harness

## Slice 6 — release wiring (done; live parity run needs a display)

- [x] Updater config (inert until keys), CI matrix (mac/win/linux), split-script update
- [x] Desktop parity checklist (deep links, exports, map tiles, MCP clients — see `docs/desktop-port.md`)

## Later — hardening (runs after the slices)

- [ ] Index-kind split (exact/text/vector/point) once DDL is confirmed
- [ ] Transactional sync (HTTP tx endpoints; batch API when available)
- [ ] WASM trap recovery (`trap.js` → recreate instance, resync scene)
- [ ] 100k-node pass: worker layouts, progressive hydration, render budgets
- [ ] First-run tour, loading/empty/error states, keyboard audit
