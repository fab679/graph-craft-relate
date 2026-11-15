# Architecture schema reference

## Node types and recommended props

| Type | Props | Example |
|---|---|---|
| `Repository` | `name`, `path`, `vcs`, `defaultBranch`, `purpose` | `acme/platform` |
| `Package` | `name`, `path`, `language`, `version`, `kind`, `purpose` | `packages/app-core` |
| `Module` | `name`, `path`, `language`, `purpose` | `app/Explorer` |
| `File` | `path`, `language`, `purpose`, `lines` | `src/main.tsx` |
| `Service` | `name`, `kind`, `runtime`, `port`, `purpose` | `relate sidecar` |
| `API` | `name`, `protocol`, `method`, `path`, `auth` | `POST /cmd` |
| `Database` | `name`, `engine`, `store`, `owner`, `purpose` | `Investigation/graph` |
| `Library` | `name`, `ecosystem`, `version`, `license`, `status` | `react@19` |
| `Test` | `name`, `path`, `kind`, `covers` | `canvas-mcp protocol tests` |
| `Config` | `path`, `kind`, `purpose` | `tauri.conf.json` |
| `Agent` | `name`, `model`, `session`, `startedAt` | `claude-code` |
| `Task` | `title`, `status`, `startedAt`, `finishedAt`, `summary` | `map app-core` |
| `Decision` | `title`, `status`, `date`, `rationale`, `adr` | `one MCP choke point` |
| `Risk` | `title`, `severity`, `kind`, `evidence`, `status` | `import cycle` |

## Relationship types

| Relationship | From → To | Meaning |
|---|---|---|
| `CONTAINS` | Repository/Package/Module → Package/Module/File | Structural containment. |
| `IMPORTS` | File/Module/Package → Module/Package/File | Source import; props `where`, `kind`. |
| `DEPENDS_ON` | Package/Service → Package/Library/Service | Declared/runtime dependency. |
| `USES` | File/Service → Library/API/Database | Runtime use; props `where`, `kind`. |
| `CALLS` | Module/Service → Module/Service/API | Call edge (optional, high volume). |
| `EXPOSES` | Service → API | Serves an endpoint/interface. |
| `READS` / `WRITES` | Service → Database | Data access. |
| `CONFIGURES` | Package/Service → Config | Reads/writes configuration. |
| `TESTS` | Test → Package/Module/File | Coverage link. |
| `OWNED_BY` | Any → Agent/team node | Ownership. |
| `LOCATED_IN` | Any → Repository/Package/File | Location. |
| `IMPLEMENTS` | Module/Service → API/Decision | Implements an interface/decision. |
| `GENERATED_BY` | File/Decision → Agent/Task | Provenance. |
| `RELATES_TO` | Any → Any | Loose association. |
| `SUPERSEDES` | Decision/Node → Decision/Node | Replaces an earlier decision. |

## Edge property conventions

- `kind`: `runtime`, `dev`, `peer`, `build`, `optional`.
- `where`: `path/to/file.ts:42` or `package.json#dependencies`.
- `confidence`: `0.0`–`1.0` (inferred edges < 0.8 should be marked).
- `source`: `manifest`, `import-scan`, `runtime`, `manual`, `agent`.
- `notes`: one line of evidence.

## Naming

- Node labels are human captions: package names, file paths, service names.
- Use `path` for stable identity; labels may change.
- Prefix external libraries with ecosystem when ambiguous: `npm:react`,
  `crates:serde`, `pypi:fastapi`.
- Keep one node per real thing; merge duplicates by `name`+`path`.

## Example subgraph

```json
[
  {"id":"repo","type":"Repository","props":{"name":"graph-craft","path":"/"}},
  {"id":"pkg-core","type":"Package","props":{"name":"@graph-craft/core","path":"packages/app-core","language":"ts"}},
  {"id":"lib-react","type":"Library","props":{"name":"react","ecosystem":"npm","version":"19.3.1"}},
  {"id":"svc-mcp","type":"Service","props":{"name":"canvas-mcp","kind":"stdio","purpose":"canvas MCP"}},
  {"id":"api-bridge","type":"API","props":{"name":"/cmd","protocol":"http","method":"POST"}},
  {"id":"db-relate","type":"Database","props":{"name":"project graph","engine":"relate"}}
]
```

Edges:

```json
[
  {"source":"repo","target":"pkg-core","pred":"CONTAINS"},
  {"source":"pkg-core","target":"lib-react","pred":"DEPENDS_ON","props":{"kind":"runtime","where":"packages/app-core/package.json"}},
  {"source":"svc-mcp","target":"api-bridge","pred":"EXPOSES"},
  {"source":"api-bridge","target":"pkg-core","pred":"USES","props":{"where":"packages/canvas-mcp/src/bridge-client.ts"}},
  {"source":"pkg-core","target":"db-relate","pred":"READS","props":{"kind":"runtime"}}
]
```

## Mapping per ecosystem

- **npm/pnpm/yarn:** `package.json` workspaces/dependencies; `tsconfig` paths;
  import statements; lockfile for versions.
- **Python:** `pyproject.toml`/`requirements.txt`; package dirs; imports;
  entrypoints.
- **Rust:** `Cargo.toml` workspace/members/dependencies; `use` statements.
- **Go:** `go.mod` module/require; package dirs; imports.
- **Java/Kotlin:** `pom.xml`/`build.gradle`; package dirs; imports.
- **Containers:** `Dockerfile`, `docker-compose.yml` services, ports,
  volumes, env.
- **Data:** SQL migrations/schema; table/collection nodes; service reads/writes.
- **CI:** workflows and jobs as `Config`/`Task` nodes with `CONFIGURES`.
