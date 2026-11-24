---
name: graph-craft-data-modeling
description: "Turn a user's dataset into a graph model: profile the data, propose entities/relationships/attributes on the canvas, ask for approval, then import or replace data with the approved model. Use when a user provides CSVs/JSON/SQL or asks to model/import data, and to reconcile model/data edits the user makes on the canvas."
---

# Graph Craft Data Modeling

Model first, approve, then import. The canvas is the shared model review
surface; the user can edit the model or data before anything is written.

Companion skills: `graph-craft-canvas` (tools), `graph-craft-collaboration`
(shared-canvas etiquette).

## One graph per dataset

Create a **new project** for each dataset/domain:

- `Dataset — <name>` for imported data.
- `Model — <name>` for a proposed model that is not imported yet.
- `Scratch — <topic>` for temporary analysis.

Never import a new dataset into an existing project without explicit consent;
never mix datasets in one graph. Use `create_project` (it creates under the
configured default project folder) or an existing dataset project.

## The approval workflow

1. **Inspect the data.**
   Files, formats, row/column samples, types, keys, nulls, cardinality,
   foreign-key candidates, PII/secrets. Do not upload or store secrets.
2. **Propose a model.**
   Entities (node types) with keys/attributes; relationships (predicates)
   with endpoints, direction, cardinality; source-column mapping; constraints.
3. **Display the model on the canvas.**
   Create a model-preview graph (nodes for entities, edges for relationships,
   attribute nodes/props) in a `Model — <name>` project or a scratch project.
   Style it for review, `fit`, and `save_perspective("Proposed model")`.
   Tell the user what to review: `set_status`, `open_inspector`,
   `set_panel("analyze")` if useful.
4. **Ask for approval.**
   Ask explicitly: "Approve this model, edit it on the canvas, or reject it?"
   Do not import until the user approves.
5. **Reconcile edits.**
   If the user edits the model/data on the canvas, re-read the scene and
   drafts; treat their edits as authoritative; update the plan. Do not
   overwrite.
6. **Import or replace.**
   Create/confirm the target project. If replacing data, confirm the exact
   project/dataset and take a perspective/backup first. Import with the
   approved model; verify counts; show a sample.
7. **Save the result.**
   Perspectives: `Data model`, `Sample`, `Quality`, `Imported`. Record the
   mapping and source in notes.

## Import surfaces

- **Import dialog (human-driven):** `get_import_model` and
  `propose_import_model` work only while the dialog is open. Ask the human to
  open Import and attach files; propose the model; the human previews and
  runs the import. The agent cannot attach files through these tools.
- **Agent-driven bulk writes:** after approval, call `bulk_create({nodes,
  edges})` with arrays of nodes/relationships. It stages everything as drafts
  in one call, resolves edge endpoints by key/name/id, dedupes against the
  canvas, and optionally syncs. Use it for CSV/JSON imports up to 10,000 nodes
  per call. For larger datasets, query/import a subset or use the import
  worker/Neo4j portal. See [`references/bulk-import.md`](references/bulk-import.md).
- **Neo4j / Aura (human-driven):** use the desktop portal **Projects → New
  project → Import from Neo4j**. It runs the engine's `relate pull` against
  Neo4j's HTTP Query API v2 into a **new** project, reports counts, and opens
  the canvas. Ask the human to enter credentials in the portal; never put a
  password in chat, notes, or memory. See
  [`references/neo4j-import.md`](references/neo4j-import.md).
- **Database MCP (optional):** for bulk Cypher imports, use the Relate DB MCP
  if configured; the canvas MCP remains the review/display surface.

## Model schema

### Entities (node types)

- `type`, `label`, `key` (primary key), `source` (file/table),
  `columns`/`attrs` (`column → prop`, type), `x`/`y` for preview layout.
- Attribute types: `string`, `int`, `float`, `bool`, `datetime`, `geo`,
  `list`, `json`.
- Mark required/unique/indexed where known.

### Relationships

- `type`/`predicate`, `from`, `to`, `via` (join columns), direction,
  cardinality (`1:1`, `1:N`, `N:M`), optional facets.
- Use `via` to record the source columns that justify the edge.

### Quality and risk

- `Quality`/`Risk` nodes: missing keys, high nulls, duplicate rows, PII,
  ambiguous joins, orphan rows, type mismatches.
- Keep evidence (counts, sample values) but redact sensitive values.

## Rendering a large graph

The canvas renders up to 10,000 nodes. Settings → Search and scene limits has
**All (10k)** and **Subset (1k)** shortcuts plus a numeric cap. For graphs
larger than 10,000, render a focused subset: a type, a time window, a radius,
or a seed neighbourhood, then save that perspective. Do not try to force a
huge graph into one scene.

## Human edits and reconciliation

The user can edit the model or imported data on the canvas (rename types,
change attributes, add/remove relationships, edit props, move nodes). Before
acting:

- `get_canvas_state` (rev/dirty), `get_scene`, `get_node`, `get_drafts`,
  `get_history`, `get_analysis`.
- Use `base_rev` on writes; on `dirty_board`, re-base on the returned patch.
- Diff the user's edits against the plan; ask if they conflict.
- Do not silently re-import over user edits; propose a merge or a new project.

## Safety

- Never delete or replace user data without exact confirmation and a backup
  perspective.
- Don't store secrets/PII in node props; redact samples.
- Separate datasets/projects; don't mix models.
- `--scope read` for reviewers; editors are explicit.
- Keep a `Proposed model` perspective and an `Imported` perspective.

## References

- [`references/model-schema.md`](references/model-schema.md) — entity/relationship/attribute schema and examples.
- [`references/modeling-best-practices.md`](references/modeling-best-practices.md) — entities vs relationships, naming, direction, temporal/provenance, supernodes, anti-patterns, checklist, sources.
- [`references/use-cases.md`](references/use-cases.md) — investigation, supply chain, knowledge graph, code architecture, lineage, recommendations, IoT, agent memory.
- [`references/bulk-import.md`](references/bulk-import.md) — `bulk_create`, CSV→JSON recipes, 10k limits, chunking, sync, quality checks.
- [`references/import-workflow.md`](references/import-workflow.md) — profile → propose → display → approve → import.
- [`references/reconciliation.md`](references/reconciliation.md) — user edits, dirty-board, merge/ask rules.
- [`references/neo4j-import.md`](references/neo4j-import.md) — Neo4j/Aura HTTP Query API import, portal, query presets, security, limitations.
