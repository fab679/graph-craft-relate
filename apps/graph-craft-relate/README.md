# graph-craft-relate (PRIORITY)

Search-first graph explorer over **Relate**, the embedded Cypher database —
zero-server graphs in the browser today, Tauri desktop next. Same features as
[`graph-craft`](../../graph-craft) (same canvas, same app shell), only the
database differs.

## Run (no server needed)

```bash
pnpm install        # from the monorepo root (pnpm-only repo)
npm run dev         # http://localhost:5174
```

Click **Show a graph snippet**: on an empty database the app loads the bundled
movies sample, then explores it. The default target `opfs:graph` keeps the
graph durable across reloads (dedicated worker + OPFS).

## Targets (Settings → target, or the `relate-target` key)

| Target | What it is |
|---|---|
| `:memory:` | In-browser WASM, this tab only |
| `opfs:name` | In-browser WASM, durable per project (default: `opfs:graph`) |
| `http://host:7474` | Shared `relate serve` (HTTP Query API v2) |
| `/relate` | Same, via the Vite proxy (`RELATE_URL=http://host:7474 npm run dev`) |

Userinfo carries Basic auth: `http://relate:TOKEN@host:7474`.

## Shared server (optional)

```bash
relate serve --database ./data/graph --http 7474 --bolt 7687 --mcp 7475
# then set the target to http://localhost:7474 (or /relate via proxy)
```

See [`docs/backend.md`](docs/backend.md) for drivers, seeding and the Docker
image, and [`TODO.md`](TODO.md) for what's next. Product direction lives in
[`docs/`](../../docs) at the monorepo root.

## Try searching

`Person` · `Person acted in Movie` · `Tom Hanks Movie` · `Movie released 1994` ·
`soap` (text) · `"Warner Bros"` · `clear`, `undo`, `expand`

## Desktop (Tauri shell)

```bash
./src-tauri/fetch-binaries.sh   # pinned relate sidecar for this machine
npm run dev:tauri               # desktop app + hot reload
npm run build:tauri             # desktop bundle (.deb/.AppImage/.dmg/…)
```

Real-file projects (directories + `.rl` bundles) served from disk via the
bundled `relate serve` sidecar — no server to manage. Details, platform
notes (macOS/Arch/Windows) and the updater story: [`src-tauri/README.md`](src-tauri/README.md)
and root [`docs/desktop-port.md`](../../docs/desktop-port.md).

## Scripts

`npm run dev` · `npm run build` (typecheck + bundle) · `npm run preview` ·
`npm run typecheck` · `npm run dev:tauri` · `npm run build:tauri`
