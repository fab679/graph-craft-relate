# Detecting and respecting user edits

## Signals

- `get_canvas_state.rev` — revision of project/selection/view/dirty/scene/
  layout/filters/groups/perspectives/analysis.
- `get_canvas_state.dirty` — unsynced draft count.
- `get_scene` — current ids, labels, edges, props.
- `get_node` — current props/neighbours.
- `get_drafts` — staged added nodes/edges and edits.
- `get_history` — undo/redo depth.
- `get_analysis` — current analysis state/overlay.
- `get_view_state` — layout/filters/styles/perspective/notes.

## Write protocol

1. Read `get_canvas_state` and keep `rev`.
2. Do the read/compute you need.
3. Mutating call with `base_rev: rev`.
4. If `dirty_board`, read `patch`, re-base, retry — never overwrite.
5. After a successful write, re-read the affected node/edge to confirm.

## Conflict rules

- **User edit vs agent plan:** ask; user edits are authoritative.
- **Two agents:** one editor; use `base_rev`; announce with `set_status`.
- **Stale scan vs live canvas:** live canvas wins for display; source code
  wins for code facts. Record the conflict.
- **Destructive:** exact confirmation; save a perspective first.

## Drafts

`get_drafts` shows what the user staged but did not sync. If you sync, you may
write their work; ask first. `sync_drafts` with schema changes requires
`applySchema:true` and human approval.

## Undo/redo

`get_history` shows availability; `undo`/`redo` change scene membership and
drafts. Sync clears history. Don't rely on undo to revert database writes.
