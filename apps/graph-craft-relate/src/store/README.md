# store/ (graph-craft-relate)

The Relate backend: `relate-store.ts` (`GraphStore` over `CypherRunner`), `cypher.ts` (every query builder — reads project scalars only), `drivers/` (WASM `:memory:`, OPFS-worker `opfs:name`, HTTP `relate serve`). See `../docs/backend.md` and root `docs/relate-validation.md`.
