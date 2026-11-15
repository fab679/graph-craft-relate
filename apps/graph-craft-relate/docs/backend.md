# Relate backend notes

## Drivers (`src/store/drivers/`)

All drivers implement `CypherRunner`: `run(statement, params)` returns
column-keyed rows; `runScript()` runs multi-statement scripts. The target
string picks the driver:

- `:memory:` → `WasmRunner`: `@relate/relate-wasm` on the page thread.
  Instant, tab-local, gone on reload.
- `opfs:name` → `OpfsRunner`: the same WASM engine inside a dedicated
  worker (`opfs.worker.ts`) with a durable `opfs://name` store. One project
  per name; a second tab holding the same name fails with `storage locked`.
- anything else → `HttpRunner`: `POST /db/neo4j/query/v2` (Neo4j Query API
  v2 subset) with `{ statement, parameters }`. Userinfo in the target becomes
  a Basic header. Scripts are split client-side (`splitScript`, quote and
  comment aware) because the endpoint takes one statement.

Envelope parsing accepts both the wire envelope (`columns`/`rows`, WASM)
and the HTTP shape (`data.fields`/`data.values`, counters).

## Query design (`src/store/cypher.ts`)

- Reads project scalars only — no surface depends on entity encodings.
- Schema discovery is pure sampling: labels, relationship types, sampled
  label→rel→label edges, per-label property samples (keys + type inference),
  best-effort `SHOW INDEXES`.
- Search compiles UI patterns to single `MATCH` statements with exact (`=`)
  or text (`CONTAINS`) filters; ids come back one column per slot.
- Sync writes in UNWIND batches (nodes by label, edges by predicate, then
  edits) and remaps temp ids. It is **not atomic** across statements yet —
  transactional sync via the HTTP tx endpoints is a TODO.
- Non-scalar property values (maps, nested objects) are stored as JSON text;
  native `point()` support is a TODO.

## Seeding

`seed/seed.cypher` is generated from the Dgraph movies seed
(`seed/convert.py`): 41 nodes, 58 relationships, `_seed` staging keys removed
at the end. The app fetches `public/seed.cypher` and runs it when "Show a
graph snippet" finds an empty database.

## Shared server

```bash
relate serve --database ./data/graph --http 7474 --bolt 7687 --mcp 7475
```

Bolt serves Neo4j drivers / neo4j-browser; MCP serves agents. `docker-compose.yml`
builds a local image and seeds it — bind/auth flags still to confirm against
the installed release (see TODO P0).
