# Relate validation

Every query in `apps/graph-craft-relate/src/store/cypher.ts` plus the seed
script, the loader statements and the import worker are validated against the
real engine (`@relate/relate-wasm`, npm `1.0.x`, in Node with the shipped
`.wasm`). Re-run after touching `cypher.ts`, `relate-store.ts`,
`relate-import.ts` or the seed — see *Method* below.

## Result (current)

**27/27 checks pass**: seed (100 statements: 41 nodes, 58 rels), schema
discovery (labels, rel types, sampled edges, property samples,
`SHOW INDEXES`), hydrate (nodes + edges), neighbours (open + directed),
shortest path, inspector (node + groups), value suggestions (text/empty/int),
compiled patterns (label-only, 2-hop, text filter, exact filter), all writes
(create nodes/edges, edit node + facet maps, property removal, delete edge,
delete node) and `CREATE INDEX` (counter `indexes_added: 1`).

Import worker validated separately in Node: CSV sniffing/quotes/multiline,
JSON/JSONL unification, profiling, key detection, cross-file join inference,
categorical split-out, counts, row/pair serving. Loader `MERGE` proven
idempotent (same ids on rerun, count stable).

## Engine findings (worked around in code)

1. **`shortestPath` + inline pattern-`WHERE` endpoints hangs the engine.**
   Both `-[*]-` and `-[*..20]-` with `(a WHERE …)` endpoints never return
   (killed at timeout). The classic form works: bind endpoints in a first
   `MATCH … WHERE`, then `MATCH p = shortestPath((a)-[*..20]-(b))`.
   `shortest()` in `cypher.ts` uses that form; never inline endpoints there.
2. **Bare-node inline-`WHERE` + `properties()` errors.** `MATCH (n WHERE
   elementId(n) = $id) RETURN … properties(n)` fails with `recursive use of
   an object…` (and can trap the instance). The separate-`WHERE` form works.
   Rule: **no inline `WHERE` on `elementId()` lookups anywhere** — all
   builders use `MATCH (…) WHERE elementId(…) = …`.
3. **Chained-statement variable rebinding.** `MATCH (a {…}) … MATCH (a {…})`
   in one statement rebinds `a` as a filter and silently matches nothing
   after the first clause. `seed.cypher` terminates every statement with `;`
   (`convert.py` enforces this); `executeScript` runs them independently.
4. **Trap cascade.** A trapped WASM instance fails every later call with
   `unreachable` (and `panic = abort` can kill a Node process outright).
   Validation uses a fresh instance per probe group; the app's trap recovery
   is a TODO (`trap.js` detection exists upstream).

## Native binary validation (Slice 0)

Live probes against the pinned `relate-linux-amd64` 1.0.1 (SHA256-checked
per the app `Dockerfile`), seeded with `public/seed.cypher` via
`relate query --database <dir>` (41 nodes / 58 rels — same counts as WASM):

- `serve --database/--http/--mcp/--auth/--safe/--host` flags confirmed;
  `--host` defaults to loopback; generated token prints as
  `auth: generated token for user relate: …` and persists as
  `<dir>.auth-token` (0600, reused on restart).
- `SHOW INDEXES` over HTTP v2 returns
  `fields=[id,name,state,…,labelsOrTypes,properties,…]` — matches the
  store's tolerant parser; default LOOKUP indexes carry null
  labels/properties (handled).
- `elementId` hash-identical across a serve restart on the seeded store
  (saved scenes are safe).
- `clone` dir → `.rl` → dir preserves 41/58; `info --json` reports
  `layout/codec/node_count/rel_count/indexes` on both layouts.
- Store dirs tolerate extra app files (open + `clone` ignore them) —
  project sidecars can co-locate with the store.
- Native `point()` wire shape:
  `{"crs":"wgs-84","latitude":…,"longitude":…,"srid":4326}`.
- `--mcp stdio` answers `initialize` + `tools/list` with
  `read_cypher`, `write_cypher`, `get_schema` (server `relate-mcp`).

Native findings (shape Slice 2+):

1. **Seed via the `query` subcommand.** Bare `relate -d <db>` ignores
   stdin (prints usage, seeds nothing); `relate query --database <db>`
   reads the statement list. `scripts/serve.sh` uses the latter.
2. **Native ids differ from WASM ids.** The binary reports
   `elementId(n)` as `4:rl-id:nX` strings; WASM reports small ints.
   The store treats ids as opaque strings, so each surface works —
   but scenes do not port across surfaces without id remapping.
3. **`serve` needs explicit `--host 0.0.0.0` in containers** (loopback
   default); desktop sidecars keep the loopback default on free ports.
4. **Managed transactions exist.** The discovery doc (`GET /`, public)
   advertises `/db/{name}/query/v2/tx` — the future transactional-sync
   path (Later). Raw probes must send `Host` (HTTP/1.1 400 otherwise);
   browser `fetch` is unaffected.

## Held gallery seeds (Slice 4, unserved: created projects stay empty)

- `seed-library.cypher`: 41 statements, 0 errors, 17 nodes / 24 rels
  (3 genres, 2 publishers, 4 authors, 8 books) — identical counts on
  WASM and the native binary.
- `seed-solar.cypher`: 13 nodes / 12 rels (1 star, 8 planets, 4 moons),
  validated on the native binary.
- Export → import → `info` round-trip preserves 41/58 on both layouts
  (the Slice 4 `.rl` data path, simulated with the pinned binary).

## Method

```bash
# compile the builders to plain JS (repo root)
./node_modules/.bin/tsc --ignoreConfig apps/graph-craft-relate/src/store/cypher.ts \
  --outdir /tmp/cypher-out --module esnext --target es2020 \
  --moduleResolution bundler --skipLibCheck
# run the harness (kept out of the repo; see /tmp/relate-check.mjs pattern):
# init @relate/relate-wasm from node_modules, executeScript(seed.cypher),
# then run every builder and assert row shapes/counts. ~30 checks, <1 min.
```

Single probes go through `/tmp/probe1.mjs` (one seeded instance, one
statement, `timeout 60`) so a hang identifies its own shape. Keep probes
hermetic: never run a suspect query against the contination instance.
