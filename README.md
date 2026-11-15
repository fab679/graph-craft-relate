# Graph Craft Relate

A local-first desktop graph workbench for the embedded **Relate** database.
Search a graph without writing a query, shape it on a live canvas, analyze it,
and share the same surface with an agent through the canvas MCP.

Private beta. Source is private; signed builds and the install page are
published separately at <https://fab679.github.io/graph-craft-relate/>.

## What is here

- `apps/graph-craft-relate` — Tauri v2 desktop shell + React app.
- `packages/app-core` — shared scene/search/sync/panels.
- `packages/graph-canvas` — the canvas engine.
- `packages/canvas-mcp` — stdio MCP server (81 tools).
- `skills/` — the Relate agent-skill family.
- `packages/skills-relate` — npm package `graph-craft-relate-skills`.
- `site/` — GitHub Pages product/install page and updater manifest.
- `packaging/aur` — Arch AUR `graph-craft-relate-bin`.

## Develop

```bash
pnpm install
npm run build:mcp
npm run dev:relate
# desktop:
cd apps/graph-craft-relate
./src-tauri/fetch-binaries.sh
pnpm exec tauri dev
```

## Build

```bash
npm run typecheck
npm run test
npm run build
cd apps/graph-craft-relate && pnpm exec tauri build
```

## Release

See [`docs/release.md`](docs/release.md), [`docs/updates.md`](docs/updates.md),
and [`docs/install.md`](docs/install.md). The short version:

1. Bump versions and `CHANGELOG.md`.
2. Push `v*`; `.github/workflows/release.yml` builds and signs.
3. Publish the signed updater manifest to the public feed.
4. `./scripts/publish-skills.sh` (or tag `relate-skills-v*`) publishes the npm
   skills package.

## Install

See [`docs/install.md`](docs/install.md) and the GitHub Pages site. Linux
AppImage/deb/rpm, macOS DMG, Windows NSIS/MSI, Arch AUR, ARM64, NixOS/Alpine
notes, and in-place signed updates are covered.

## Agents

```bash
npx graph-craft-relate-skills
node packages/canvas-mcp/dist/cli.js --app-id ai.graphcraft.relate
```

The Relate database MCP credential is in the app's **Settings → Agent access**.

## Security / privacy

See [`SECURITY.md`](SECURITY.md) and [`PRIVACY.md`](PRIVACY.md). Relate
telemetry is disabled for app-spawned sidecars. Never commit keys or
credentials.
