# Memory workflows

## Retrieval

```
list_projects
# find "Memory — <user>" / "Memory — <project>"
open_project({id})
list_perspectives
open_perspective({name:"Memory — overview"})
run_search({query:"preference"})          # or a topic
get_scene({limit:500, includeProps:true})
get_node({id})
```

Answer with the relevant memory and its source/confidence; do not dump the
whole memory graph.

## Write a preference

```
get_canvas_state
create_node({type:"Preference", label:"Concise answers", props:{text:"prefers concise answers", category:"communication", confidence:1, sensitivity:"private", scope:"global"}})
create_edge({source:userId, target:prefId, pred:"PREFERS"})
create_node({type:"Source", label:"User said", props:{kind:"user", at:"2026-11-15"}})
create_edge({source:pref, target:source, pred:"SOURCE"})
sync_drafts({applySchema:true})
set_status({message:"Remembered: prefers concise answers"})
save_perspective({name:"Memory — preferences"})
```

Ask consent first for private preferences.

## Write a decision/task/session

- `Decision`: title, rationale, date, status; link to `Project`/`User`.
- `Task`: title, status, outcome; link `WORKED_ON` to project/session.
- `Session`: agent, model, start/end, summary; link to tasks/decisions.
- `Agent` node if you want to show which agent did what; link `GENERATED_BY`/`OWNED_BY`.

## Consolidation

- Before writing, search for an existing node with the same meaning.
- If updating, `update_node`; if replacing, create a new node and add
  `SUPERSEDES` to the old one.
- Lower confidence or mark `status: "superseded"` on stale memories.
- If two memories conflict, add `CONTRADICTS` and ask the user.

## Retention

- Set `expiresAt` for time-bound facts (temporary preferences, project state).
- Periodically review `Memory — recent` and archive/delete stale nodes with
  user approval.
- Deletion removes the node and its edges; confirm with the user.

## User edits

The user can edit memory nodes on the canvas. Before using memory:

- `get_canvas_state` (rev/dirty), `get_scene`, `get_node`, `get_drafts`,
  `get_history`.
- Re-read after edits; treat user-authored values as authoritative.
- If a user deletes a memory, do not resurrect it unless they ask.

## Transparency

- `set_status` when remembering/recalling.
- `navigate({route:"canvas"})` + `open_perspective` to show the memory graph.
- `open_inspector` on the memory node to show the user the exact record.
- Save perspectives as checkpoints: `Memory — overview`, `Memory — preferences`,
  `Memory — project <name>`, `Memory — recent`.
