# Import workflow

## 1. Profile

- Formats, encoding, delimiter, headers, row count.
- Column types, nulls, duplicates, min/max/samples (redacted).
- Candidate keys and foreign keys; cardinality; PII/secrets.
- For large files, sample rather than loading everything into the agent.

## 2. Propose

- Entities/relationships/attributes and `via` mappings.
- Quality/risk notes.
- Preview layout (x/y or a layout after sync).

## 3. Display for approval

```
create_project({label:"Model — <name>"})   # or use an existing model project
# stage entity/relationship preview nodes/edges
sync_drafts({applySchema:true})
apply_layout({layout:"cluster"})
set_style(...)
fit()
save_perspective({name:"Proposed model"})
set_status({message:"Proposed model ready — approve, edit on canvas, or reject"})
open_inspector({id:keyEntityId})
```

Ask: “Approve this model, edit it on the canvas, or reject it?” Do not import
before approval.

## 4. Import

### Human-driven dialog
Ask the human to open Import and attach the files. Use
`get_import_model`/`propose_import_model` while it is open; the human reviews
and runs. The agent cannot attach files through these tools.

### Agent-driven (approved model)
Create/confirm the dataset project; stage `create_node`/`create_edge` from the
mapping; `sync_drafts({applySchema:true})`; verify counts; show a sample.

### Bulk database import
If the Relate DB MCP is configured, use `write_cypher`/bulk statements with the
approved model; then display the result on the canvas. Keep the canvas MCP for
review/visualization.

## 5. Replace/delete

- Confirm the exact project/dataset with the user.
- Save a perspective/backup first (`Data model`, `Imported`).
- Delete/replace only with explicit confirmation; use exact labels/captions.
- Verify the new counts and show the result.

## 5. Verify and save

- `get_schema`, `get_scene`, `get_scene({limit:...})`, `get_node`.
- Check counts, sample labels, relationships, and quality notes.
- Save perspectives: `Data model`, `Sample`, `Quality`, `Imported`.
- Record the source and mapping in `set_notes`.

## Limits

- Canvas scene cap 10,000 nodes; use limits/pagination or a focused subset.
- Import worker for large files; don't stage thousands of nodes individually.
- `get_import_model`/`propose_import_model` only while the dialog is open
  (`import_not_open` otherwise).
