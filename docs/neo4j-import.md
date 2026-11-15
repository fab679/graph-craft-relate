# Importing Neo4j into Relate

Graph Craft Relate imports Neo4j/Aura data through the engine's native
`relate pull` command. The app exposes it as **Projects → New project →
Import from Neo4j**.

## Research summary

| Question | Answer |
|---|---|
| Native import path? | `relate pull` (Relate v1.0.1+). |
| Protocol? | Neo4j **HTTP Query API v2** under the hood. |
| Source URI? | `http(s)://…` directly; `neo4j+s://…` (Aura) maps to HTTPS; `neo4j://host:7687` / `bolt://host:7687` map to `http://host:7474`. Other Bolt ports are refused. |
| Credentials? | Basic auth: `NEO4J_USERNAME`, `NEO4J_PASSWORD`; optional `NEO4J_DATABASE`. |
| What can be copied? | Whatever the Cypher query returns as graph elements: nodes, relationships, paths. |
| Destination? | A new Relate store (`<project>/graph`), or an `.rl` bundle path. |
| Progress? | One process, one checkpoint at the end; no incremental progress. |
| Reverse direction? | `relate push` mirrors Relate → Neo4j/Aura. |
| Direct dump import? | No. `neo4j-admin database dump` produces Neo4j store files, not a Relate import format. |

`relate pull --help` (v1.0.1):

```
Usage: relate pull [--from FILE] --query Q [--param N=V] [--allow-plaintext] --database PATH

  --from FILE        Env file (NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD,
                     NEO4J_DATABASE); omitted: use process environment variables
  --query Q          Cypher statement, `;`-separated statement list, file path,
                     or `-` (stdin); every statement must RETURN graph elements;
                     all run in one process, one checkpoint at the end
  -d, --database PATH  Destination directory or .rl bundle (required; not :memory:)
  --param N=V        Bind a source query parameter (repeatable)
  --allow-plaintext  Permit Basic auth to a non-loopback http:// Query API
```

### Why the portal asks for a folder

The folder picker is **not** asking for your Neo4j installation or data
directory. Relate stores every project as a local folder containing
`project.json`, `files/`, and `graph/`. The picker chooses the **parent folder
for the new Relate project**; the portal creates a new subfolder named after
the project. Existing Relate projects are never modified.

For MCP/automation, `import_neo4j` accepts `targetDir` (exact new folder) or
`parentDir` (create a subfolder) so no picker is needed.

### Bolt URIs and the HTTP Query API

The portal accepts the URI forms Neo4j tools print. The engine maps them to
the Query API address:

| `NEO4J_URI` | Query API address |
|---|---|
| `https://host:port` / `http://host:port` | as given |
| `neo4j+s://<id>.databases.neo4j.io` (Aura) | `https://<id>.databases.neo4j.io` |
| `neo4j://host:7687` / `bolt://host:7687` | `http://host:7474` |
| `neo4j://` / `bolt://` on any other port | refused — pass the explicit `http(s)` Query API URI |

Under the hood `relate pull` still uses the **HTTP Query API v2** (JSON over
HTTP/S), not the Bolt wire protocol. A standard Bolt URI is a convenience
alias, not a Bolt connection. If the network only exposes Bolt (7687) and not
the Query API (7474/HTTPS), `pull` cannot connect; enable the Query API, or use
a Bolt-driver ETL / CSV / APOC export instead. Bolt URIs that map to plaintext
HTTP on a non-loopback host need **Allow plaintext** (or use `https://` /
`neo4j+s://`).

The import was validated end-to-end against both a live Relate `serve` endpoint
and a local **Neo4j Desktop** instance:

- Neo4j Desktop via `neo4j://127.0.0.1:7687` (mapped to the Query API on
  `http://127.0.0.1:7474`) → **79 nodes / 133 relationships**, 1 constraint,
  5 indexes; the app opened the new project, showed the schema, and displayed
  all 79 nodes in an Atlas view.
- Relate `serve` (same Query API shape): all nodes + relationships → **12
  nodes / 13 relationships**; connected pattern → **6 nodes / 5
  relationships**.

That proves Bolt-URI mapping, auth, query handling, destination store, schema
copy, and canvas display. Aura still needs its own connectivity/auth test.

## Portal (human-driven, recommended)

1. Open **Projects**.
2. In **New project**, choose **Import from Neo4j**.
3. Fill in:
   - **Project name** — a new folder is created; existing projects are never
     modified.
   - **Neo4j URI (Bolt or HTTP)** — `neo4j://localhost:7687` or
     `bolt://localhost:7687` (standard Bolt, mapped to HTTP 7474),
     `neo4j+s://<id>.databases.neo4j.io` (Aura), or an explicit
     `http(s)://…` Query API URI.
   - **Database** — defaults to `neo4j`; leave blank for the server default.
   - **Username / Password** — Basic auth. Prefer a read-only Neo4j user.
   - **Cypher query** — every statement must return graph elements.
   - **Allow plaintext HTTP** — only for a non-loopback `http://` host on a
     trusted network.
4. **Choose folder and import** → pick the parent folder for the new project.
5. The portal reports node/relationship counts and the engine's pull summary.
   **Open project** switches to the new canvas.

The password is passed to the one-shot local engine process as an environment
variable. It is not persisted, logged, or written into the project. Errors are
redacted before display.

### Query presets

All nodes and relationships (default):

```cypher
MATCH (n) RETURN n;
MATCH ()-[r]->() RETURN r
```

A connected subgraph:

```cypher
MATCH (n)-[r]->(m) RETURN n, r, m LIMIT 10000
```

A label-scoped subgraph:

```cypher
MATCH (n:Person) RETURN n;
MATCH (a:Person)-[r]->(b:Person) RETURN r
```

A path sample:

```cypher
MATCH p=(a:Person {name:"Ada"})-[*1..3]-(b:Person)
RETURN p LIMIT 100
```

Rules:

- `RETURN n`, `RETURN r`, or `RETURN p` — graph elements, not scalars.
- Separate statements with `;`; all run in one process.
- The query is read-only in practice; use a read-only user so a mistake cannot
  write to the source.
- `LIMIT` large scans; the source query is executed by Neo4j.

## MCP / agent import

The canvas MCP exposes `import_neo4j`:

```json
{
  "label": "Dataset — Neo4j",
  "targetDir": "/home/me/GraphCraftRelate/Dataset-Neo4j",
  "envFile": "/home/me/.config/graph-craft/neo4j.env",
  "query": "MATCH (n) RETURN n; MATCH ()-[r]->() RETURN r",
  "open": false
}
```

- `targetDir` (exact new folder) or `parentDir` (create a subfolder) is
  required; no native picker.
- `envFile` is an absolute path to an owner-only (`0600`) file with
  `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`, `NEO4J_DATABASE`. It is
  preferred because the password stays out of tool arguments (MCP hosts may
  log calls).
- `uri`/`username`/`password` also work for convenience.
- `open: true` switches the app to the new project after import.
- Returns `{project, nodes, rels, summary}`; credentials are never returned.
- Existing projects are never modified. The tool is a write tool and is
  hidden under `--scope read`.

The app command is `neo4jImport`; the store method is
`ProjectStore.neo4jImport`. It works from any board (Projects, Data,
Settings, Canvas) because the project command registry is app-level.

## CLI equivalent

Create an env file with mode `0600` (never commit it):

```bash
cat > neo4j.env <<'EOF'
NEO4J_URI=https://<id>.databases.neo4j.io
NEO4J_USERNAME=neo4j
NEO4J_PASSWORD=<password>
NEO4J_DATABASE=neo4j
EOF
chmod 600 neo4j.env
```

Pull into a new project folder:

```bash
mkdir -p "My Neo4j Import/files"
relate pull \
  --from neo4j.env \
  --query 'MATCH (n) RETURN n; MATCH ()-[r]->() RETURN r' \
  --database "My Neo4j Import/graph"
```

Verify and open:

```bash
relate info --database "My Neo4j Import/graph" --json
```

Write a `project.json` (`{ "label": "My Neo4j Import", "kind": "graph-craft-relate" }`)
and register the folder through the app, or use the portal (which does this
for you).

Parameterized source query:

```bash
relate pull --from neo4j.env \
  --query 'MATCH (n:Person {team:$team}) RETURN n' \
  --param team=platform \
  --database ./Platform/graph
```

Plaintext remote HTTP (trusted network only):

```bash
relate pull --from neo4j.env --allow-plaintext \
  --query 'MATCH (n) RETURN n' --database ./graph
```

## Multi-label nodes

Neo4j nodes can carry several labels; Relate preserves **all** of them. The
canvas still needs one display category for color and the legend, so the app
uses the **least frequent (most specific) label**, not `labels[0]`. A common
label shared by most nodes — for example a broad `Reference Entity` — does not
win color preference just because it is primary.

- `get_scene` / `get_node` return `cat` (display category) and `labels` (all
  labels).
- The inspector shows every label; style rules apply to `cat`.
- If a node has only one label, that label is used.
- Ties are broken alphabetically, so the choice is deterministic.
- Schema/search still sees every label; the common label remains available for
  data work even though it is not the color category.

The local Neo4j test (79 nodes) had `Reference Entity` on every node plus
`Process` / `Decision` / `Outcome` / `InformationObject`; the canvas now shows
those four specific categories (23 / 14 / 8 / 34) instead of one generic type.

## What is copied

- Nodes: labels, properties, element identity (Relate may assign new ids).
- Relationships: type, direction, endpoints, properties.
- Paths returned by the query are decomposed into their nodes/relationships.
- Schema items the source exposes (constraints/indexes) are reported and
  recreated where the destination supports them.
- Only the rows the query returns. Isolated nodes need their own
  `MATCH (n) RETURN n` statement; a connected-pattern query misses them.

Not copied: Neo4j users/roles, databases, APOC procedure state, query
bookmarks, Bloom dashboards, or Neo4j-specific store files.

## Limitations

- **HTTP Query API only.** Bolt URLs (`neo4j://`, `bolt://`) do not work. The
  Query API must be enabled and reachable from the app host.
- **One checkpoint.** A large pull has no incremental progress; if it fails,
  retry into a fresh project folder.
- **No merge into an existing project from the portal.** The portal always
  creates a new project. Merging/updating an existing store is a CLI/ETL
  decision; `relate pull` can reuse nodes/relationships by identity, but the
  portal does not expose that risk.
- **No delete propagation.** Pull is additive; source deletions do not remove
  destination data.
- **Type/DDL differences.** Some Neo4j types, constraints, or index options
  may be skipped or mapped differently; the pull summary reports skipped
  schema.
- **Query cost.** The source Neo4j executes the query; broad scans can be
  expensive. Use labels, properties, and `LIMIT`.
- **TLS.** Use a valid certificate. Self-signed or private-CA endpoints need
  the host trust store configured; the portal does not disable verification.
- **No progress UI.** The modal shows an indeterminate “Importing…” state.
  Large graphs can take minutes; keep the app open.

## Alternatives

| Path | Fit | Notes |
|---|---|---|
| `relate pull` (this portal) | **Recommended** | Native, preserves graph elements, no ETL code. |
| `relate push` | Reverse migration | Relate → Neo4j/Aura, with labels/types/merge keys/dry-run. |
| APOC `apoc.export.cypher.all` | Script export | Produces a Cypher script; Relate's Cypher subset may not accept every APOC/procedure/schema statement; needs review. |
| CSV export + Import dialog | Tabular data | Works for rows, but you must design the graph model and joins; relationship identity is lost. |
| `neo4j-admin database dump` | Backup/restore between Neo4j | Not importable into Relate. |
| Bolt driver / custom ETL | Full control | More code; useful for incremental sync, transforms, or non-graph side data. |

## Security

- Use HTTPS for remote sources; `--allow-plaintext` is only for trusted
  networks.
- Use a read-only Neo4j user for imports.
- Do not put credentials in the URL, query, project name, or notes.
- The portal keeps credentials in memory only; the CLI env file must be
  `0600` and deleted after use.
- Do not store passwords in graph properties or agent memory.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| “Bolt URI on port … has no Query API mapping” | Use port 7687, or the explicit `http(s)` Query API URI. |
| “Use the Neo4j base URI … not /query/v2” | Remove the `/db/.../query/v2` suffix. |
| 401 / Unauthorized | Wrong user/password/database, or the Query API requires a different auth scheme. |
| 404 / connection refused | Query API disabled, wrong port/path, firewall, or the server is not reachable from this machine. |
| “plaintext HTTP to a remote host is blocked” | Use `https://`, or enable **Allow plaintext** only on a trusted network. |
| “every statement must RETURN graph elements” | Return nodes/relationships/paths, not counts/scalars. |
| 0 nodes pulled | The query returned no rows, the label/database is wrong, or the source is empty. |
| Only connected nodes pulled | Add `MATCH (n) RETURN n` to include isolated nodes. |
| TLS certificate error | Use a valid certificate or configure the host trust store; do not disable verification. |
| Partial/failed pull | Retry into a new folder; the portal removes the failed folder. |
| Very slow | Narrow the query, add labels/`LIMIT`, or run off-peak. |

## Implementation notes

- UI: `packages/app-core/src/pages/Neo4jImportModal.tsx`.
- MCP: `import_neo4j` in `packages/canvas-mcp/src/toolDefs/projects.ts`; app
  command `neo4jImport` in `packages/app-core/src/app/App.tsx`.
- Optional store capability: `ProjectStore.neo4jImport(input)` in
  `packages/app-core/src/store/projects.ts`.
- Relate implementation:
  `apps/graph-craft-relate/src/store/projects.ts` → `neo4jImport`.
- Sidecar runner: `runSidecar(args, env)` in
  `apps/graph-craft-relate/src/store/drivers/sidecar.ts`; credentials are
  passed as process env to `relate pull`.
- The portal creates `<project>/project.json` and `<project>/files/`, then lets
  `relate pull` create `<project>/graph`. It registers the project only after
  a successful pull and removes the folder on failure.
- No credential is written to disk or returned in the result.
