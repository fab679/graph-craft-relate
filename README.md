# graph-craft monorepo

Search-first graph workbenches — one canvas, one app shell, two databases.

| Craft | Database | Repo | Start here |
|---|---|---|---|
| **graph-craft-relate** (PRIORITY) | Relate (embedded Cypher) | splits to its own repo | [`apps/graph-craft-relate`](apps/graph-craft-relate) |
| **graph-craft** | Dgraph (server) | splits to its own repo | [`apps/graph-craft`](apps/graph-craft) |

Shared code travels as versioned packages, never as relative imports:

- [`packages/graph-canvas`](packages/graph-canvas) → `@graph-craft/canvas`
  (WebGL/Canvas2D engine, 13 modules, every file ≤ ~460 lines)
- [`packages/app-core`](packages/app-core) → `@graph-craft/core`
  (search, scene, sync, panels — coded against `GraphStore`, no backend)
- [`packages/canvas-mcp`](packages/canvas-mcp) → `graph-craft-canvas-mcp`
  (stdio MCP server driving the live canvas through the desktop bridge)

## Quick start

```bash
pnpm install         # pnpm only — npm cannot resolve `workspace:*` deps
npm run dev:relate   # http://localhost:5174 — zero server needed
npm run dev:craft    # http://localhost:5173 — needs Dgraph (see app README)
npm run build        # typecheck + bundle both apps
```

## Brand

See [`docs/brand.md`](docs/brand.md) for the Cobalt Blueprint direction used by the product page.

## Docs

Product direction and plans live in [`docs/`](docs):

- [`install.md`](docs/install.md) · [`release.md`](docs/release.md) ·
  [`updates.md`](docs/updates.md) · [`omarchy.md`](docs/omarchy.md) ·
  [`brand.md`](docs/brand.md)
- [`vision.md`](docs/vision.md) · [`roadmap.md`](docs/roadmap.md) ·
  [`architecture.md`](docs/architecture.md) · [`mcp-plan.md`](docs/mcp-plan.md) ·
  [`desktop-port.md`](docs/desktop-port.md) · [`repo-split.md`](docs/repo-split.md)
- [`relate-research.md`](docs/relate-research.md) — Relate strengths/weaknesses
- [`relate-validation.md`](docs/relate-validation.md) — engine validation results

Every folder carries its own `README.md` + `TODO.md`; each app has an
`AGENTS.md` for agent contributors.

## Rules for contributors (human or agent)

1. **No file over ~500 lines.** Split, don't grow.
2. **Core never imports a backend.** Backend differences live behind
   `GraphStore` caps + per-app query builders.
3. **Apps stay repo-independent**: no relative imports outside the app
   folder; shared code only via `@graph-craft/*` versioned deps.
4. **Verify before claiming done**: `npm run build` (both apps) plus, for
   `cypher.ts` changes, the engine validation in `docs/relate-validation.md`.
