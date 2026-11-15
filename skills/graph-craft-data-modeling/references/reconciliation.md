# Reconciling user edits

The user can edit the model or data on the canvas at any time.

## Detect

- `get_canvas_state` — `rev`, `dirty`, board, project, scene counts.
- `get_scene` — compare ids/labels/edges/props with your last read.
- `get_node` — inspect one node's current props.
- `get_drafts` — staged user edits (added nodes/edges, property edits).
- `get_history` — undo/redo depth.
- `get_analysis` — analysis changes (may indicate a new question/view).

## Protect writes

- Pass `base_rev` from the last `get_canvas_state` on mutating calls.
- On `dirty_board`, re-base on the returned `patch`; do not overwrite.
- Re-read the specific node/edge before `update_node`/`delete_*`.
- Never re-import over a user-edited scene without asking.

## Decide

- **User edits the model:** treat as authoritative; update the plan; if the
  edit changes a key/relationship, ask about re-import.
- **User edits imported data:** preserve; don't resync from the source unless
  asked. Use `get_drafts` to see staged edits.
- **Conflict:** ask the user which version wins; record a `Decision` node in
  the model/memory graph if useful.
- **Destructive change:** confirm exact labels; save a perspective first.

## Merge vs new project

- Small additive edits → merge into the current project.
- New dataset/domain or a materially different model → create a new project
  and keep the old one; don't overwrite history.
- Use perspectives (`Proposed model`, `Imported`, `User edits`) as checkpoints.
