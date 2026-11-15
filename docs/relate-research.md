# Relate research (November 2026)

Source: [github.com/relatedb/relate](https://github.com/relatedb/relate) (`v1.0.1`,
1.0.2 tag cut), [relatedb.ai](https://relatedb.ai/) docs, `docs/limitations.md`,
the WASM / MCP / HTTP API specs, and hands-on validation of every query in
[`apps/graph-craft-relate`](../apps/graph-craft-relate) against `@relate/relate-wasm`
(all 27 checks green — see `docs/relate-validation.md`).

Relate ("Relate by Neo4j") is an AI-native, open-source (Apache 2.0),
in-memory, in-process **embedded property-graph engine in Rust**, speaking
current **Cypher**. It is an experimental **Neo4j Labs** project, not a
supported Neo4j product. The honest limits list is upstream
`docs/limitations.md` — this page summarises what matters for graph-craft.

## Why it fits graph-craft-relate

- **Embeddable today.** The same engine ships as a CLI, a Rust crate, Python /
  Node / Java / Go / Swift bindings, a typed C ABI — and
  **`@relate/relate-wasm` on npm**, which runs Cypher in the browser with no
  server. Our app uses it directly.
- **Durable local projects.** A graph is a `.rl` single-file bundle, a
  directory, or `:memory:`, durable through an fsync'd WAL + Parquet
  checkpoints (`clone` converts layouts). In the browser, `opfs://name` stores
  give durable per-project graphs. A project is a file you can share or check in.
- **Standard Cypher.** openCypher TCK as the dialect floor (retired pin:
  3892/3892 scenarios), 80+ functions, `shortestPath`, quantified path
  patterns. Our whole store is plain Cypher — no vendor lock-in beyond the
  engine itself.
- **Agent-ready.** Built-in MCP server (`read_cypher` / `write_cypher` /
  `get_schema`), an agent skill bundle (`relate skill install`), a safe mode
  that refuses unlabeled writes and unbounded scans, and one stable JSON
  envelope on every surface. This is the database side of our canvas+MCP vision.
- **Modern extras.** Vector search (`CREATE VECTOR INDEX`, `SEARCH`, hybrid
  vector + full-text), WGS-84/Cartesian points with R-tree indexes,
  `EXPLAIN`/`PROFILE`, `LOAD CSV`, `pull`/`push` Neo4j↔Relate subgraph
  mirroring.
- **Zero-ops server when you want one.** `relate serve` hosts Bolt + HTTP
  (Neo4j Query API v2) + MCP from one process; neo4j-browser works over Bolt.

## Weaknesses and limits (verified + documented)

- **Days old, experimental.** v1.0.x, Labs disclaimer, fast-moving API. Pin
  versions (`@relate/relate-wasm@1.0.x`, CLI `v1.0.1`) and re-verify on bump.
- **In-RAM working set.** No paging or spill-to-disk; the graph must fit in
  memory. Single-process engine; overlapping writers get `write-write
  conflict` (no retry); single-level transactions only.
- **One graph per statement.** Fixed namespaces (`neo4j`/`system`/…), no
  multi-database switching, no composite/federated/sharded setups, no RBAC.
  `serve` is plaintext-only (TLS via proxy) with a single token.
- **Traversal ceilings.** Explicit hop bounds default to max 500 (knob to
  2000); unbounded walks stop at 32 hops. `shortestPath` is unbounded by hops
  (bounded by relationship count). Query text capped at 4 MiB.
- **WASM specifics.** No Parquet codec in the browser (JSON snapshots),
  single-threaded, OPFS only inside a dedicated worker, and `panic = abort`:
  a trap kills the instance and it must be recreated (`trap.js` detects it).
- **Points-only geo.** No polygons; richer geometry is host-language work.
- **Ecosystem immaturity.** npm/PyPI publishes only just landed; drivers,
  ORMs and hosting stories are thin compared to Neo4j/Dgraph.

## Relate vs Dgraph for the two crafts

| | graph-craft-relate (Relate) | graph-craft (Dgraph) |
|---|---|---|
| Deploy | Embedded / file / one process | Zero + Alpha servers (Docker) |
| Scale | Single-machine RAM | Distributed, horizontal |
| Query | Cypher 25 (standard) | DQL + GraphQL (niche) |
| Schema | Optional (labels materialize) | Declared types/predicates/indexes |
| Reverse edges | Native both directions | Needs `@reverse` per predicate |
| Text search | Works unindexed (scan) | Needs `@index` up front |
| Agents | MCP server + skill built in | Must build our own MCP |
| Maturity | v1.0, experimental | v25.x, production-used |
| Desktop fit | WASM embed now, real files via Tauri | HTTP to Alpha, same as web |

## Open verification items (tracked in app TODOs)

- `SHOW INDEXES` row shape across surfaces (works on WASM; HTTP shape assumed).
- Index kinds beyond the v1 `indexed` chip (exact/text/vector/point).
- `elementId` stability across restarts/checkpoints (matters for saved scenes).
- Native `point()` seed values vs lat/lng floats (wire shape).
- `serve` bind/auth flags for the Docker image.
