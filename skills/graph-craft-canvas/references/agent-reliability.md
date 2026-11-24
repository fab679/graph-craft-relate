# Reliable agent playbook

Use this when a task spans several tool calls, a human may edit the canvas, or
a call fails/times out. The goal is to avoid duplicate data, lost edits, and
blind retries.

## State first, then act

Always establish context before writing:

```
get_canvas_state          # board, project, rev, dirty count, scene size
list_projects             # real project ids (never invent one)
get_scene / get_schema    # what exists already
get_drafts                # staged work from you or the human
get_history               # can the human undo?
```

Before seeding or importing, check whether the data/types already exist. If a
sample or domain graph is already present, reuse or update it instead of
creating a second copy. Re-running a request should be safe: look for the
existing nodes/edges/types first, and use `get_drafts` to see whether a prior
attempt staged work but never synced.

## Revisions and concurrent edits

`base_rev` is optional, but use it when you read state and a human may edit
before your write:

- **Pass `base_rev`** for writes that depend on a scene you just read, on a
  shared canvas, after a pause, or in any multi-agent session.
- **Omitting it is safe only** in a tightly controlled sequence where you
  immediately act on your own state and no human/agent is editing.
- On `dirty_board`, the error carries the current snapshot as `patch`. Re-read
  the patch, merge your intent, and retry with the new `rev`. Do not overwrite
  the human's change.
- Re-read after long analysis runs, project/perspective switches, and any
  operation that hydrates the scene.

## Temp ids and post-sync remapping

- `create_node` returns `tmp:…`. Keep it.
- `create_edge` may reference temp ids before sync; both endpoints must be on
  the canvas.
- `sync_drafts` returns `remap` (temp → real). Temp ids are invalid afterwards.
- Re-read the scene or use `remap` for every id you hold. Scene history is
  cleared by sync, so undo cannot cross it.
- If a sync returns `schema_review_required`, the draft is still staged.
  Inspect the schema, get human approval, then retry with `applySchema: true`.

## Scene vs database

The canvas scene is a **view/selection**, not the whole database:

- `get_scene` returns the current scene; `get_project`/`info` returns database
  counts. They can differ.
- `add_to_scene` / `remove_from_scene` change display membership only.
- `create_node` / `create_edge` stage data; `sync_drafts` writes it.
- `delete_node` / `delete_edge` delete database data immediately.
- Filters (`hiddenTypes`, `hiddenRel`, `hops`, `hideOthers`) change the visible
  graph and therefore what analysis runs on.
- A project switch/reopen starts with an empty scene; `open_perspective`
  restores a saved view.
- If data seems missing, check scene membership, filters, pagination
  (`truncated`), and the current project before assuming deletion.

## Multi-label nodes

Neo4j-style nodes can carry several labels. The app keeps every label on the
node and chooses a **display category** for color/legend:

- `cat` is the least frequent (most specific) label, not `labels[0]`.
- A common/shared label (e.g. `Reference Entity`) does not take color
  preference just because it is primary.
- `get_scene`/`get_node` return `cat` and `labels`; the inspector shows all
  labels.
- Style by `cat`; use `labels` when you need to reason about every label.
- Single-label nodes use their only label; ties break alphabetically.
- Schema/search still sees every label. Schema edges expand every endpoint
  label, so pattern search and relationship suggestions work for the specific
  category (`Decision`, `Process`, …) even when a common label is primary.

## Schema and naming

Choose names once and reuse them:

- Node labels/types: singular PascalCase — `Person`, `Organization`, `Movie`,
  `Genre`.
- Relationship predicates: UPPER_SNAKE — `ACTED_IN`, `IN_GENRE`, `OWNS`,
  `KNOWS`.
- Property keys: lowerCamelCase or the source's exact keys; keep them stable
  across nodes of the same type.
- Pick a caption property per type (`name`, `title`, `label`) and pass it to
  `set_style({patch:{caption:"name"}})`.
- New types/predicates are a schema change. `sync_drafts` stops at
  `schema_review_required`; get approval before `applySchema: true`.
- Reuse existing types/predicates; do not create `Person` and `person` or
  `ACTED_IN` and `actedIn` variants.

## Scale, limits, and context windows

**Storage vs display:** the database can hold far more nodes than the canvas
shows. The scene is a **view/selection capped at 10,000 nodes**; the database
itself has no app-level node cap (practical limits are memory/disk, and the
browser import worker caps files at 200k rows / 256 MB per file — use the
CLI/import worker for larger data).

Agent-facing limits:

- `get_scene` defaults to 1000 items, max 10000; use `limit`/`offset` and check
  `truncated`. The scene cap still applies.
- `run_search`/pattern results are capped by the Settings limit (10–10,000);
  `set_search_limits({limit, per})` changes it.
- `get_viewport` returns visible ids; `get_focus`/`get_node` return one node
  with neighbours.
- Analysis overlays can be large; read the `get_analysis` summary first and
  only pull the overlay when needed.
- Long analysis is worker-backed. `run_algorithm` waits for the settled state,
  but very large graphs can exceed the ~12s MCP timeout; poll `get_analysis`
  until `running` is false.

**Context-window discipline.** Never pull the whole database into the model
context. Make the app do the work and return a small answer:

1. `get_project`/`get_project info` — counts, not rows.
2. `run_search` with a small `limit`, or `get_scene({limit, offset})` with
   props/positions omitted unless required.
3. `get_focus` / `get_node` for one entity; `get_analysis` summary for
   algorithm results; `get_groups` for group summaries.
4. Use aggregates (`count`, `collect(...)[0..N]`) through the database MCP for
   large tables; never `MATCH (n) RETURN n` into chat.
5. Use `export_png`/`export_svg` when the human needs the whole picture; use
   perspectives as checkpoints instead of re-reading everything.
6. Chunk large reads/writes; for thousands of rows use the Import dialog/worker
   or the database MCP, not thousands of `create_node` calls.
7. State what you sampled (“top 20 by PageRank”, “1-hop neighbours of X”) so the
   human knows the answer is scoped.

## Timeouts and mutation recovery

A timeout means the MCP layer stopped waiting — **not necessarily that the app
failed**. A mutation may have applied.

1. Do not immediately repeat a create/sync.
2. Read `get_canvas_state`, `get_drafts`, `get_view_state`, or `get_scene`.
3. If the change applied, continue from the observed state.
4. If it did not, retry the idempotent read or the mutation once.
5. For long analysis, poll `get_analysis` instead of re-running.
6. For native pickers (create/import/export), a timeout may mean the human is
   still choosing a folder; wait for them.

## Safety and confirmations

- Destructive tools require exact values: project label, group name,
  perspective name, node caption/label, or `confirm: true`.
- Never invent project ids or paths; use `list_projects` results.
- Never delete/replace user data without explicit intent and a saved
  perspective/checkpoint.
- Announce impactful actions with `set_status` before relayouts, imports, or
  syncs.
- `--scope read` hides every write/destructive tool; use it for observers.

## Transparency and checkpoints

- `set_status` while working; `navigate`/`set_panel`/`open_inspector`/`fit` so
  the human can follow.
- Save named perspectives before big changes (`set_notes` for provenance).
- Record what you did and why in notes or agent/task nodes when the graph is a
  shared work product.
- The graph is the audit trail; don't hide state in prompt context.

## Error recovery map

| Error | Immediate next action |
|---|---|
| `canvas_not_ready` | `navigate({route:"canvas"})` or `open_project`. |
| `unknown_project` | `list_projects`; use a returned id. |
| `unknown_node` / `unknown_group` / `unknown_perspective` | Re-read `get_scene` / `get_groups` / `list_perspectives`. |
| `dirty_board` | Re-base on the returned `patch`, then retry with its `rev`. |
| `schema_review_required` | Inspect `schema`; get approval; `sync_drafts({applySchema:true})`. |
| `confirmation_mismatch` | Use the exact value named in `message`. |
| `confirmation_required` | Pass the required `confirm` argument. |
| `timeout` | Re-read state before retrying; poll `get_analysis` for long runs. |
| `invalid_*` | Read the enum/catalog (`get_algorithm_catalog`, `get_view_state`) and retry. |
| `bridge_unavailable` | Start the app; the server re-reads the bridge file. |
| `command_failed` | Read `message`; usually an invalid id/arg or backend error. |

## Tool call shapes (do not guess bulk wrappers)

The MCP is per-call, not a bulk object. Common shapes:

```js
set_style({type:"Person", kind:"node", patch:{color:"#ef4444", icon:"person", caption:"name"}})
set_style({type:"Movie", kind:"node", patch:{caption:"title", imageProp:"poster"}})
set_style({type:"KNOWS", kind:"rel", patch:{color:"#64748b"}})
// one type per call; there is no {node:{...}, relationship:{...}} form
// caption = property name shown as the label; imageProp = property with an image URL

create_node({type:"Person", label:"Ada", props:{name:"Ada"}, x:0, y:0})
create_edge({source:"tmp:…", target:"4:…", pred:"KNOWS"})
sync_drafts({applySchema:true})
update_node({id:"4:…", set:{role:"Lead"}, del:["oldKey"]})
delete_node({id:"4:…", confirm:"Ada"})
delete_edge({source:"4:…", target:"4:…", pred:"KNOWS", confirm:true})

run_algorithm({kind:"pagerank", directed:true})
set_analysis_ends({from:"4:…", to:"4:…", run:true})
save_perspective({name:"Overview"})
open_perspective({name:"Overview"})
delete_perspective({name:"Overview", confirm:"Overview"})
create_group({nodeIds:["4:…","4:…"], name:"Core"})
run_search({query:"Person acted in Movie", limit:100})
navigate({route:"canvas"})
```

If a signature is unclear, inspect the tool list/schema in the host or read
[`tool-reference.md`](tool-reference.md). Do not invent a wrapper shape and do
not retry a different shape blindly after a validation error — read the
message.

## Icon selection

Use literal, domain-appropriate canvas icons rather than generic ones:

| Domain | Good defaults |
|---|---|
| People | `person` |
| Organizations / companies | `building`, `factory`, `store` |
| Movies / media | `film`, `camera`, `video`, `mic`, `music`, `image` |
| Finance | `bank`, `card`, `dollar`, `wallet`, `creditCard`, `cart`, `bag` |
| Places / geo | `pin`, `location`, `globe`, `compass`, `route`, `mountain`, `water` |
| Events / time | `event`, `clock`, `flag` |
| Risk / security | `shield`, `alert`, `lock`, `fingerprint`, `radar` |
| Infrastructure | `server`, `database`, `cloud`, `network`, `wrench`, `zap` |
| Documents / knowledge | `file`, `document`, `book`, `folder`, `package` |
| Transport | `plane`, `ship`, `train`, `truck`, `bike`, `rocket` |
| Health / education / culture | `hospital`, `school`, `graduation`, `museum` |

`star` is a rating/favorite, not a default for "important". App-chrome names
(`groups`, `eye`, `layers`, `time`, `db`) are not canvas icons. The full
catalogue is in `workflows.md` and `tool-reference.md`.
