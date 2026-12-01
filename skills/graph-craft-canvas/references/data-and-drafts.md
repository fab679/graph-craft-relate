# Data writes: drafts, sync, schema, deletes

The canvas uses the same two-phase write model as the human's save pill:
**stage** changes, then **sync** them. This keeps reads non-mutating and lets
the human inspect/undo work before it reaches the database.

## The draft lists

`get_drafts` returns:

```json
{
  "addedNodes": [{"id":"tmp:...", "cat":"Person", "props":{...}, "x":0, "y":0}],
  "addedEdges": [{"source":"tmp:...", "target":"4:rl-id:n0", "pred":"KNOWS"}],
  "nodeEdits": {"<real id>": {"set":{...}, "del":["oldKey"]}},
  "edgeEdits": {"<source>|<pred>|<target>": {"source":"...","target":"...","pred":"...","facets":{...}}},
  "dirtyCount": 3,
  "schemaReview": null
}
```

Draft state is persisted per project; it survives a switch. The save pill in
the UI shows the dirty count.

## Staging a node

`create_node` accepts:

- `type` (required) — node category/type.
- `label` — display caption; defaults to `props.name`/`title`/`label` or
  `<Type> N`.
- `props` — property values. Strings are parsed by the app's value parser;
  numbers/booleans pass through.
- `rels` — `[{pred, target, dir?}]` to nodes **already on the canvas**;
  `dir:"in"` points the relationship into the new node.
- `x`, `y` — world coordinates; omit to place at the viewport centre.

Returns `{ok:true, id:"tmp:...", label:"..."}`. Keep the temp id.

Validation at stage time: type/property names must be letters/digits/
underscore; a relationship predicate that is a known scalar property is
rejected; unknown predicates are treated as new relationship types.

## Staging edits and edges

- `update_node({id, set, del, types?})` — stages property sets/deletes on a
  scene node (temp or real). `types` gives scalar types for new keys.
- `create_edge({source, target, pred})` — stages a relationship. Both
  endpoints must be on the canvas; `source` may equal `target` for a self-loop.
- `update_edge({source, target, pred, set?, del?})` — stages facet edits:
  `set` adds or updates keys, `del` removes keys, independently of the inspector.
  Sync writes the change; no need to delete and recreate the edge.

## Relationship properties (facets)

Relationship properties describe the connection, not either endpoint. Use them
for:

- **time**: `since`, `until`, `observed_at`, `valid_from`, `valid_to` — when the
  relationship was true, not just when the nodes existed;
- **weights**: `weight`, `cost`, `distance`, `duration`, `capacity` — numeric
  facets can drive weighted path/analysis options where offered;
- **confidence/provenance**: `confidence`, `source`, `evidence`, `method`;
- **role/context**: `role`, `position`, `department`, `share`, `status`.

Read them with `get_scene({includeProps:true})` (`edges[].facets`). The canvas
DetailCard edits them by clicking an edge. The canvas MCP has no separate
edge-facet staging tool yet: create the edge with the database MCP, or set the
facet in the UI, then `get_drafts`/`get_scene` to verify. Never flatten a
relationship property onto a node just to make it visible.

## Syncing

`sync_drafts` with no arguments:

- If no schema changes are needed: writes nodes, edges, and edits; returns
  `{ok:true, nodes, edges, edits, remap}`.
- If schema changes are needed: returns
  `{ok:false, error:"schema_review_required", schema:{types, preds}}`.
  Inspect the draft, get human approval, then call
  `sync_drafts({applySchema:true})`.

The `remap` maps every temp id to its real id. After sync:

- Temp ids are gone; update any ids you hold.
- Scene history is cleared (undo cannot cross a sync).
- The app reloads the schema and hydrates the scene.

`sync_drafts` also returns `{ok:true, nodes:0, edges:0, edits:0, note:"Nothing
to sync"}` when the draft is empty.

## Discarding

`discard_drafts({confirm:true})` drops added nodes/edges and edits and removes
temp nodes from the scene. It does not touch synced data.

## Deletes (immediate)

- `delete_node({id, confirm})` — immediate DB delete of the node and its
  relationships. `confirm` must equal the node's caption **or** label (the
  error message tells you the expected value). Unsaved temp nodes are removed
  from the draft instead.
- `delete_edge({source,target,pred,confirm:true})` — immediate DB delete of
  one relationship. The relationship must exist on the canvas or in drafts.
- Deleting a synced node/edge cannot be undone by scene undo. Confirm with the
  human first.

## Schema

`get_schema` returns `types`, `props`, `edges`, `fields`, and `caps`. New
types/predicates are created by the sync's schema draft; indexes/reverse
settings follow the backend's `schemaCaps` and may be best-effort (Relate DDL
varies by surface/version). If schema application fails, the error is
surfaced; the draft remains.

### Naming conventions

Choose names once and reuse them across the graph:

- Node types: singular PascalCase — `Person`, `Organization`, `Movie`, `Genre`.
- Relationship predicates: UPPER_SNAKE — `ACTED_IN`, `IN_GENRE`, `OWNS`,
  `KNOWS`.
- Property keys: lowerCamelCase or the source's exact keys; keep them stable
  within a type.
- Pick a caption property per type (`name`, `title`, `label`) and use
  `set_style({patch:{caption:"name"}})`.
- Avoid near-duplicates (`Person`/`person`, `ACTED_IN`/`actedIn`); reuse the
  existing type/predicate. New types are a schema change: get approval before
  `applySchema: true`.

### Scene vs database

`get_scene` is the current view; `get_project`/`info` reports database counts.
They can differ. `add_to_scene`/`remove_from_scene` change display membership
only; `keep_only({ids})` clears the rest of the scene (or pass no ids to keep
the current selection). Importing a scene with embedded snapshot data creates
draft nodes/edges, so `sync_drafts` writes them into the database; merge mode
dedupes against nodes already on the canvas. `delete_nodes`/`delete_edges`
remove data permanently after `confirm: true`; `create_node`/`create_edge` stage data and `sync_drafts` writes it;
`delete_node`/`delete_edge` delete data immediately. If data seems missing,
check scene membership, filters, pagination (`truncated`), and the project
before assuming deletion.

## Limits

- `get_scene` default 1000 items, max 10000. Use `offset` to page.
- `run_search` limit max 10000.
- The scene itself is capped at 10,000 nodes by the app.
- Bulk imports belong in the Import dialog/worker, not thousands of
  `create_node` calls. The import tools are only available while the dialog
  is open (`get_import_model`, `propose_import_model`).
- Chunk large reads/writes; the scene is capped at 10,000 nodes and analysis
  overlays can be large.
- A timeout on a mutation may mean the app applied it after the MCP stopped
  waiting. Re-read `get_drafts`/`get_canvas_state`/`get_scene` before retrying
  a create or sync; do not duplicate staged work.

## Data model notes

- Node ids are backend strings (e.g. `4:rl-id:n0`); temp ids are `tmp:...`.
- Categories are node labels/types; relationship types are predicates.
- Multi-label nodes keep all labels in `labels[]`. `cat` is the **least
  frequent (most specific)** label, so a common shared label does not win
  color/legend just because it is `labels[0]`. Style by `cat`.
- Facets are relationship properties (properties on the edge itself). They
  are first-class: they travel in scene exports when props are included, show
  in the edge inspector, and can be read with `get_scene({includeProps:true})`.
- The canvas scene is a list of ids plus positions/styles; the database may
  contain more nodes than the scene shows.
- `get_node` can read a DB node even if it is not on the canvas; use
  `add_to_scene` to display it.
