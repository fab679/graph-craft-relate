# Neo4j → Graph Craft import

Use this when the user wants to bring an existing Neo4j or Aura graph into
Graph Craft Relate. The native path is the engine's `relate pull`, which speaks
Neo4j's **HTTP Query API v2** — not Bolt.

**Bolt URIs:** the engine accepts the URI forms Neo4j tools print and maps
them to the Query API:

- `neo4j+s://<id>.databases.neo4j.io` (Aura) → `https://…`
- `neo4j://host:7687` / `bolt://host:7687` → `http://host:7474`
- `neo4j://` / `bolt://` on other ports → refused; use the explicit `http(s)`
  Query API URI.

Under the hood it still uses the **HTTP Query API v2**, not the Bolt wire
protocol. If the network only exposes Bolt (7687) and not the Query API
(7474/HTTPS), `pull` cannot connect; enable the Query API or use a Bolt-driver
ETL/CSV/APOC export. A standard Bolt URI on a non-loopback host maps to
plaintext HTTP and needs `allowPlaintext` (or use `neo4j+s://`/`https://`).

Validated with a local Neo4j Desktop instance: `neo4j://127.0.0.1:7687`
imported **79 nodes / 133 relationships** (1 constraint, 5 indexes) into a new
project, and the app displayed all 79 nodes.

## Ask before importing

Collect, without storing secrets:

1. **Neo4j URI** — `neo4j://host:7687` or `bolt://host:7687` (standard Bolt,
   mapped to HTTP 7474), `neo4j+s://<id>.databases.neo4j.io` (Aura), or an
   explicit `http(s)://` Query API URI. Non-standard Bolt ports are refused;
   ask for the Query API URI. Remove any `/db/.../query/v2` suffix.
2. **Database name** — often `neo4j`; blank means the server default.
3. **Username/password** — recommend a read-only user. Do not put credentials
   in a prompt, note, node property, or memory. Ask the human to enter them in
   the portal; if using the CLI, have them create a `0600` env file.
4. **Scope** — all nodes/relationships, a label, a subgraph, or a custom
   Cypher query. Every statement must `RETURN` graph elements.
5. **Target** — a **new** project, named for the dataset
   (`Dataset — <name>`). Never merge a new dataset into an existing project
   without explicit consent.

If the user has not approved an import yet, propose the scope and the target
project first. Do not run a write/pull on your own.

## Human-driven portal (preferred)

The desktop app has **Projects → New project → Import from Neo4j**. Guide the
human:

- Enter the HTTP URL, database, username/password, query.
- The portal creates a new project folder, runs `relate pull`, and reports
  node/relationship counts.
- The human clicks **Open project**; the canvas opens with the imported data.
- Credentials are used once and not saved; a plaintext-HTTP warning appears
  for non-loopback `http://`.

The agent cannot attach files or type the human's password for them. Do not
ask the human to paste a password into chat.

## MCP tool: `import_neo4j`

The canvas MCP can drive the same import without the picker:

```js
import_neo4j({
  label: "Dataset — Neo4j",
  targetDir: "/home/me/GraphCraftRelate/Dataset-Neo4j", // or parentDir
  envFile: "/home/me/.config/graph-craft/neo4j.env",     // preferred
  query: "MATCH (n) RETURN n; MATCH ()-[r]->() RETURN r",
  open: false
})
```

- `targetDir` must not exist; `parentDir` must exist. One is required.
- `envFile` is an absolute `0600` file with `NEO4J_URI`,
  `NEO4J_USERNAME`, `NEO4J_PASSWORD`, `NEO4J_DATABASE`. Prefer it over
  `uri`/`username`/`password`, which may be logged by the MCP host.
- The tool creates a **new** project, registers it, returns
  `{project,nodes,rels,summary}`, and never returns credentials.
- `open: true` switches the app to the new project; otherwise call
  `open_project` after reviewing.
- Works from any board; it is a write tool, hidden by `--scope read`.

**The folder is a local Relate project destination, not the Neo4j folder.**
Relate projects are folders (`project.json`, `files/`, `graph/`); the tool
creates a new subfolder under `parentDir` or uses the exact `targetDir`.

## CLI path (when the human explicitly asks)

If the human wants a scripted import and has created an env file themselves:

```bash
# neo4j.env is owner-only (0600); do not cat it or log it
relate pull \
  --from neo4j.env \
  --query 'MATCH (n) RETURN n; MATCH ()-[r]->() RETURN r' \
  --database "<new project>/graph"
relate info --database "<new project>/graph" --json
```

Rules:

- The destination must be a new/empty store; `pull` creates it. Do not point
  it at a project whose sidecar is open.
- Use `--param name=value` for source parameters.
- `--allow-plaintext` only for a non-loopback `http://` host on a trusted
  network; prefer HTTPS.
- One process, one checkpoint; there is no progress output.
- On failure, retry into a fresh folder; partial stores are not a resume
  point.
- After a successful pull, write the project manifest/register it through the
  app (the portal does this automatically).

## Query presets

```cypher
-- all nodes + relationships (includes isolated nodes)
MATCH (n) RETURN n;
MATCH ()-[r]->() RETURN r

-- connected sample
MATCH (n)-[r]->(m) RETURN n, r, m LIMIT 10000

-- one label and its relationships
MATCH (n:Person) RETURN n;
MATCH (a:Person)-[r]->(b:Person) RETURN r

-- a path/neighbourhood
MATCH p=(a:Person {name:"Ada"})-[*1..3]-(b:Person)
RETURN p LIMIT 100
```

A connected-pattern query misses isolated nodes. Add `MATCH (n) RETURN n` when
the user expects the whole graph.

## Multi-label nodes

Neo4j nodes can have several labels; Relate keeps all of them. The canvas
needs one category for color/legend, so it uses the **least frequent (most
specific)** label, not `labels[0]`. A common/shared label (for example a broad
`Reference Entity`) does not take color preference.

- `get_scene`/`get_node` expose `cat` (display category) and `labels` (all
  labels).
- The inspector shows all labels; style by `cat`.
- Single-label nodes use their only label; ties break alphabetically.
- The common label remains in the schema/search; it is just not the color
  category.
- `get_schema` edges expand every endpoint label, so pattern search and
  relationship suggestions work for the specific category (`Decision`,
  `Process`, …) even when a common label is primary.

## After import

1. Open the new project; the scene starts empty. Use the empty-state sample,
   `run_search`, or a saved perspective to display the imported data.
2. `get_schema` — verify labels, properties, predicates, and counts.
3. `get_scene`/`get_project` — compare scene vs database counts.
4. `apply_layout`, `fit`, `set_style` with domain icons, `save_perspective`
   (`Imported`, `Sample`, `Schema`).
5. `set_notes` — record source URL (without credentials), database, query
   scope, timestamp, and any skipped schema.
6. Show the human a sample and ask whether the model matches expectations.

## Model reconciliation

The source schema is the initial model, but the human may edit it on the
canvas (rename types, change properties, add/remove relationships). Before
further imports or updates:

- Re-read `get_canvas_state`, `get_scene`, `get_node`, `get_schema`,
  `get_drafts`, `get_history`.
- Treat human edits as authoritative; do not re-import over them silently.
- For a follow-up pull, propose a new project or an explicit merge plan; the
  portal never merges into an existing project.
- Use `base_rev` and handle `dirty_board` by re-basing on the patch.

## Security

- Never store Neo4j passwords/tokens in graph props, notes, perspectives, or
  memory.
- Redact credentials from logs, screenshots, and status messages.
- Prefer HTTPS and a read-only source user.
- Do not disable TLS verification.
- Delete any temporary env file after use.
- Do not import users/roles, APOC state, or other non-graph source internals.

## Limitations

- HTTP Query API only; Bolt URLs do not work.
- Query API must be enabled/reachable; firewall/port/path issues surface as
  connection errors.
- Additive only; source deletions do not propagate.
- One checkpoint; large graphs can take a long time.
- Some Neo4j types/index options may be skipped; report them.
- No direct `neo4j-admin dump` import; that is Neo4j's store format.
- CSV/APOC/ETL are alternatives when `pull` cannot express the scope.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Bolt URL rejected | Use `http://`/`https://` Query API base URL. |
| 401 | Check user/password/database; use a read-only user. |
| 404/refused | Query API disabled, wrong port/path, or unreachable host. |
| Plaintext blocked | Use HTTPS or explicitly allow plaintext on a trusted network. |
| 0 rows | Wrong label/database/scope, or empty source. |
| Only connected nodes | Add `MATCH (n) RETURN n` for isolated nodes. |
| TLS error | Valid certificate / host trust store; do not disable verification. |
| Slow | Narrow labels/properties, add `LIMIT`, run off-peak. |
