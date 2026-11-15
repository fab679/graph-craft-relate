---
name: graph-craft-agent-memory
description: "Use Graph Craft as a transparent, editable memory graph for agents and users: preferences, durable facts, decisions, tasks, sessions, sources, confidence, sensitivity, and conflicts. Use to remember across sessions, show what an agent knows, and let the user inspect, correct, or delete memories."
---

# Graph Craft Agent Memory

Memory lives in a **visible graph**, not hidden prompt state. The agent writes
memories as nodes/edges; the user can inspect, edit, and delete them on the
canvas. This gives transparency and a shared ground truth.

Companion skills: `graph-craft-canvas` (tools), `graph-craft-collaboration`
(shared-canvas etiquette).

## One graph per concern

Create a **new project** for each memory scope:

- `Memory — <user>` for personal preferences and durable facts.
- `Memory — <team>` for shared team knowledge.
- `Memory — <project>` for project-specific decisions and context.
- `Memory — Scratch` for temporary/session notes (delete or archive later).

Never mix private memory with architecture or datasets. Ask before storing
personal data. Use `create_project` (desktop asks the human for a folder) or
an existing memory project.

## Schema

### Node types

| Type | Use |
|---|---|
| `User` | The person (name/alias only; no secrets). |
| `Preference` | Likes/dislikes, tone, tools, workflow, constraints. |
| `Fact` | Durable factual knowledge (project, stack, environment). |
| `Decision` | A decision and its rationale/date. |
| `Task` | Work item/status/outcome. |
| `Session` | A session/agent run, with start/end and summary. |
| `Project` | A codebase/dataset/effort the memory is about. |
| `Source` | Where the memory came from (user said, file, URL, agent). |
| `Question` | A question the user asked (optionally answered). |
| `Insight` | A synthesized observation; lower confidence than a fact. |
| `Constraint` | Hard rule/limit (time, budget, privacy, compliance). |

### Relationship types

`PREFERS`, `REMEMBERS`, `ABOUT`, `DECIDED`, `WORKED_ON`, `MENTIONED`,
`SOURCE`, `SUPERSEDES`, `CONTRADICTS`, `DEPENDS_ON`, `ASKED`, `ANSWERED`,
`OWNED_BY`, `RELATES_TO`.

### Properties

- `text` / `summary` — concise atomic statement.
- `confidence` — 0–1.
- `sensitivity`: `public` | `internal` | `private` | `secret`.
- `scope`: `global`, `project`, `session`.
- `createdAt`, `updatedAt`, `expiresAt` (ISO).
- `source` — user/file/URL/agent; `sourceRef` for a link/path.
- `agent` — which agent wrote it; `session` — session id.
- `verifiedBy` — user/agent confirmation.
- `tags` — array of short labels.

## Read memory before acting

1. `list_projects` → find the right `Memory — …` project.
2. `open_project` / `list_perspectives` / `open_perspective`.
3. Retrieve with `run_search` (topic/preference), `get_scene` (inventory), or
   `get_node` (one memory). Use `get_analysis` if the memory graph has been
   analyzed (e.g., communities of related facts).
4. Prefer `confidence` and recent `updatedAt`; surface uncertainty.
5. Do not dump private memories into a public answer; summarize what is
   relevant and cite the node/source.

## Write memory

1. Check for an existing node with the same meaning; update it instead of
   duplicating.
2. `create_node` with the right type and props; link it:
   - `Preference` → `User` via `PREFERS`.
   - `Fact`/`Decision` → `Project` via `ABOUT`/`DECIDED`.
   - `Source` → memory via `SOURCE`.
   - `Session`/`Task` → `Project` via `WORKED_ON`.
3. `sync_drafts({applySchema:true})` after schema approval.
4. `set_notes`/`set_status` to explain what was remembered; `save_perspective`
   for a checkpoint.
5. If the user corrects a memory, update the node and use `SUPERSEDES` from
   the new/corrected node to the old one; don't silently delete history.

## Consent and privacy

- **Ask before storing personal data** (name, location, contacts, health,
  finances, private preferences). Say what you will store and why.
- Never store credentials, tokens, passwords, API keys, or full private
  documents. If the user shares one, redact and do not persist it.
- Mark sensitivity; keep private memories in a dedicated project.
- The user can inspect/edit/delete any memory; respect their edits and
  deletions on the canvas.
- Honor retention/expiry (`expiresAt`) and deletion requests; remove edges
  with the node.
- Do not infer sensitive attributes (health, ethnicity, politics, religion,
  sexual orientation) unless the user explicitly states them for a task.

## Conflict handling

- If two memories disagree, add `CONTRADICTS` and ask the user which is true.
- If a newer source supersedes an older one, `SUPERSEDES` and lower the old
  node's confidence or mark `status: "superseded"`.
- Never overwrite a user-authored memory without their confirmation.

## Transparency

- Record `Agent`/`Session`/`Task` nodes for what you did and why.
- `set_status` when reading/writing memory; `navigate` to the memory canvas
  when the user wants to see it.
- Use perspectives: `Memory — overview`, `Memory — preferences`,
  `Memory — project <name>`, `Memory — recent`.
- The graph is the audit trail; don't rely on hidden context.

## Human edits

Users can edit memory nodes/props/edges on the canvas. Before using memory:

- `get_canvas_state` (rev/dirty), `get_scene`, `get_node`, `get_drafts`,
  `get_history`.
- Re-read after a user edit; treat their edits as authoritative.
- Use `base_rev` on writes; on `dirty_board`, re-base on the returned patch.

## References

- [`references/memory-schema.md`](references/memory-schema.md) — full schema and examples.
- [`references/memory-workflows.md`](references/memory-workflows.md) — retrieval, writing, consolidation, retention.
- [`references/privacy.md`](references/privacy.md) — consent, sensitivity, secrets, deletion.
