# Repository split

Each craft ships from its own GitHub repository. Shared code travels as
**versioned packages**, never as relative imports — both apps already obey
this (verified: no `../../` escapes from `apps/*/src`).

## Target layout

- `graph-craft-packages` (or one repo per package): `packages/graph-canvas`,
  `packages/app-core`, `packages/canvas-mcp` → published as
  `@graph-craft/canvas`, `@graph-craft/core`, `graph-craft-canvas-mcp`
  on npm (private scope until v1).
- `graph-craft`: everything under `apps/graph-craft/` + its `docs/` —
  depends on the published `@graph-craft/core`.
- `graph-craft-relate`: everything under `apps/graph-craft-relate/` + its
  `docs/` — depends on published `@graph-craft/core` + `@relate/relate-wasm`.

## Procedure

1. Publish packages (from the monorepo, in order):
   `npm --workspace packages/graph-canvas publish` (bump to a real version
   first, e.g. `0.2.0`), then `packages/app-core` with its
   `@graph-craft/canvas` dependency set to that version, then
   `packages/canvas-mcp` (no workspace deps; needs `npm run build` first
   so `dist/` ships the `canvas-mcp` bin).
2. Per app, in a scratch dir:
   - `cp -r apps/graph-craft <new-repo> && cd <new-repo>`
   - point `@graph-craft/*` deps at the published versions
     (`npm pkg set dependencies.@graph-craft/core=0.2.0`)
   - `rm -rf node_modules dist package-lock.json && npm install`
   - `npm run build` must pass untouched — the app is self-contained
     (own tsconfig, vite config, index.html, `.gitignore`, `AGENTS.md`).
3. `git init`, first commit, push to the new GitHub repo.
4. `scripts/split-repos.sh` automates step 2 (takes the package version).

## Afterwards

- Feature work lands in `app-core`/`graph-canvas` first (patch/minor
  releases); apps bump deps to adopt. Same features, same release notes.
- Backend-only work stays in the app repos (`src/store/**`, `seed/`).
- Breaking core changes: major bump + a codemod note in the app TODOs.
