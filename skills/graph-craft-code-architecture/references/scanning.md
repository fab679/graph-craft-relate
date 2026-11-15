# Scanning a codebase

Read-only inventory first; write to the canvas only after you have a plan.

## 1. Establish the root and scope

- Repository root, workspace/monorepo layout, package manager.
- What is in scope: whole repo, one package, one service, one feature.
- What is out of scope: generated code, vendored code, build output,
  `node_modules`, `dist`, `target`.

## 2. Manifests

| Ecosystem | Files |
|---|---|
| Node | `package.json`, `pnpm-workspace.yaml`, `tsconfig*.json`, lockfiles |
| Python | `pyproject.toml`, `requirements*.txt`, `setup.cfg` |
| Rust | `Cargo.toml`, workspace members |
| Go | `go.mod`, `go.sum` |
| Java/Kotlin | `pom.xml`, `build.gradle*` |
| Containers | `Dockerfile`, `docker-compose.yml`, `k8s/*.yaml` |
| CI | `.github/workflows/*` |

Capture package names, paths, versions, dependencies (runtime/dev/peer),
workspace edges, and entrypoints.

## 3. Imports and usage

- Resolve imports to workspace packages/files where possible; external
  imports become `Library`/`Package` nodes.
- For each `IMPORTS`/`USES` edge, record `where` (file:line) and `kind`.
- Don't map every import in a huge repo: start with package-to-package edges,
  then add file-level edges for architecture-critical files (entrypoints,
  boundaries, config, migrations, shared libs).
- Mark inferred edges with `confidence` < 0.8 and `source: "import-scan"`.

## 4. Services, APIs, databases

- `docker-compose`/k8s services: name, ports, depends_on, volumes, env keys
  (never values).
- HTTP/GraphQL/RPC routes: method/path/protocol; link to the service.
- Database engines/stores: engine, store path/name, owning service; link
  `READS`/`WRITES`.
- Sidecars/workers/queues: service nodes with `kind`.

## 5. Tests and configs

- Test suites/specs as `Test` nodes with `covers` links.
- Build/deploy/runtime configs as `Config` nodes with `CONFIGURES` links.
- Note missing tests as `Risk` nodes.

## 6. Agent work

- Create `Agent`, `Task`, `Decision`, `Risk` nodes as you work.
- Link generated/changed files with `GENERATED_BY` to the task/agent.
- Record evidence and confidence; never claim a dependency you did not verify.

## 7. Redaction and secrets

- Never copy env values, tokens, credentials, private URLs, or customer data
  into node props.
- Use paths and names, not file contents.
- If a path is sensitive, redact it (e.g., `~/.../private/...`).

## 8. Incremental updates

- Re-read the scene and compare with the plan.
- Update existing nodes (`update_node`) and edges instead of duplicating.
- Mark removed/stale items `status: "deprecated"` or remove with human
  approval; keep a perspective checkpoint before destructive changes.
- Save `Architecture — baseline` and `Architecture — current` perspectives.
