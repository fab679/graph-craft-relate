# Contributing

This is a private-beta repository. Keep changes focused, tested, and free of
secrets.

## Build

```bash
pnpm install
npm run typecheck
npm run test
npm run build
cd apps/graph-craft-relate && pnpm exec tauri build
```

## Rules

- No file over ~500 lines; split instead of growing.
- Core never imports a backend; backend differences live behind `GraphStore`.
- Apps stay repo-independent; shared code only through `@graph-craft/*`.
- Do not commit `node_modules`, `dist`, `target`, fetched sidecar binaries,
  signing keys, `.env` files, or credentials.
- Destructive operations need exact confirmations and a saved perspective.
- Agent/MCP changes must keep the command registry and bridge tests green.
- Update `CHANGELOG.md` and docs when behavior changes.
