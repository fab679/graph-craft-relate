# Architecture

Two crafts, one canvas, one app shell. The database is a plug-in.

```
┌─ apps/graph-craft ─────────┐   ┌─ apps/graph-craft-relate ────┐
│ Dgraph flavour              │   │ Relate flavour  (PRIORITY)    │
│  src/store/dgraph-store.ts  │   │  src/store/relate-store.ts   │
│  src/store/search-dql.ts    │   │  src/store/cypher.ts         │
│  src/store/dgraph-types.ts  │   │  src/store/drivers/*         │
│  seed/ + docker-compose.yml │   │  seed/ + docker-compose.yml  │
└──────────┬──────────────────┘   └──────────┬───────────────────┘
           │  implements GraphStore           │  implements GraphStore
           └──────────────┬───────────────────┘
                          ▼
            ┌─ packages/app-core ─────────────┐
            │ App shell (backend-neutral)      │
            │  store/   GraphStore contract    │
            │  search/  pattern parse + build  │
            │  hooks/   scene/drafts/algo/...  │
            │  components/ + panels/ + styles  │
            └──────────────┬──────────────────┘
                           ▼
            ┌─ packages/graph-canvas ─────────┐
            │ Canvas engine (DB-agnostic)      │
            │  engine/  13 modules ≤ 460 lines │
            │  react/   GraphCanvas wrapper    │
            │  sim/ style/ geom/ model/       │
            └─────────────────────────────────┘
```

## Desktop + multi-project layer (Slices 0–6)

Each app grows a Tauri shell beside its web bundle (`src-tauri/` inside
the app folder, so the repo split carries it). The Relate shell spawns
`relate serve` as a sidecar per open project; the app talks to it
through the unchanged `HttpRunner`. Projects (`docs/projects.md`) are a
shared-core abstraction — `ProjectRef` + `ProjectStore` + project-scoped
`Storage` — with per-craft implementations (Relate: OPFS/paths/`.rl`;
Dgraph: named endpoints). Agents reach the data through each craft's
database MCP and the canvas through the shared `packages/canvas-mcp`
server (see `docs/mcp-plan.md`). Details: `docs/desktop-port.md`.

## Rules

- **No file over ~500 lines.** The original `engine.ts` (2509) and `App.tsx`
  (1490) are split along the seams above; keep new files small.
- **Core never imports a backend.** `packages/*` may not reference Dgraph or
  Relate. Backend differences live behind `GraphStore` (`caps`,
  `schemaCaps`, `help`, `syncLabel`) plus per-backend query builders.
- **Apps never relatively import outside their folder.** Each app consumes
  `@graph-craft/core` (and `@relate/relate-wasm` for relate) as versioned
  package dependencies, so each app extracts cleanly into its own GitHub
  repository (see `docs/repo-split.md`).
- **Every folder carries `README.md` + `TODO.md`.** The README says what the
  folder owns; the TODO lists what is next there. Both stay short.

## Data flow (both crafts)

1. `store.loadSchema()` builds the **perspective**: categories, properties
   (+index info) and sampled category→relationship→category edges.
2. Search compiles UI `Pattern`s through the backend (`search()`), returning
   node ids; the scene hydrates them (`hydrate()`).
3. The canvas renders `NodeInput[]`/`EdgeInput[]` derived by `deriveVisible`
   (type/relationship/time/collapse filters).
4. New nodes/edges/edits accumulate in the draft lists (persisted to
   localStorage); `sync()` reviews schema changes, writes, and remaps
   backend ids back into the scene, groups and saved scenes.

## Key contracts

- `GraphStore` (`packages/app-core/src/store/types.ts`): schema, hydrate,
  neighbours, shortest path, inspect, suggest, sample, search, sync, delete,
  schema statements, optional `seedSample()`.
- `CypherRunner` (`apps/graph-craft-relate/src/store/drivers/types.ts`):
  one statement in, column-keyed rows out — WASM, OPFS-worker and HTTP
  drivers are interchangeable behind it.
- Engine modules (`packages/graph-canvas/src/engine/`): pure functions over
  one `EngineState`; `Engine.ts` is the delegating public shell.
