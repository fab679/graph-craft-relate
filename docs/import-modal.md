# Import modal: CSV/JSON → graph (design + v1 status)

Drop tabular files, get a proposed graph model, preview it, run it — with an
agent able to drive every step. Shared `app-core` feature; both crafts ship it
with per-backend loaders.

**Status: v1 implemented** (`packages/app-core/src/import/`, `relate-import.ts`,
`dgraph-import.ts`). Worker parse/profile/inference/counts validated in Node;
Relate loader Cypher validated against `@relate/relate-wasm` (MERGE
idempotent). Open decisions UI, URL sources, canvas staging layer, MCP tools
and the Dgraph live-fire test remain — see `src/import/TODO.md`.

## Design direction

- **Intent.** A researcher at their desk with an export folder: 5 minutes ago
  they got `orders.csv` + `customers.csv`; 5 minutes from now they want to
  *see* the graph. Feel: workbench-tight, decisive — a loading dock, not a
  wizard. The verb is **materialize**.
- **Domain.** Loading dock, manifest, bill of lading, customs inspection,
  joins as shipping routes, batches as pallets. Vocabulary in the UI: source,
  manifest, model, preview, run.
- **Signature.** The **model manifest**: inferred entities and relationships
  rendered as a mini node-link sketch *inside* the modal (not a form, not a
  table) — the same canvas glyphs at postage-stamp size. Rejecting: (1) a
  generic multi-step form → the manifest sketch is the review surface;
  (2) a raw column-mapping table → columns fold under their entity, joins
  draw as edges; (3) a blocking progress bar → run state streams row counts
  *and* paints arriving nodes live on the canvas behind the modal.
- **System.** Compose existing primitives: `DialogShell` + `useDialogBehavior`
  (Escape, focus return), `gc-dialog` glass at a wider `720px` import
  variant, `ComboBox` for entity/key pickers, `chips` for column roles,
  tabular numerals for all counts, one accent (indigo) reserved for the Run
  action and live progress. States everywhere: empty/dragging, profiling,
  proposed, previewing, running/paused/cancelled, done, error-with-retry.

## UX flow

Entry: Scenes panel "Import", empty-state tertiary button, `I` shortcut,
agent tool call. The modal never blocks the canvas — it is non-modal visually
(glass, canvas visible) but focus-trapped while open.

1. **Source.** Drop zone (CSV/TSV/JSON/JSONL files, globs as multi-pick, URL
   field, paste box). Each source becomes a manifest card: name, size, rows
   (counted streaming), sniffed delimiter, encoding issues flagged, not failed.
2. **Profile.** Worker streams each file: per-column inferred type (with
   confidence + sample values), null ratio, distinct ratio → key candidates
   (stars, not decisions), categorical columns flagged. Cross-file: value
   overlap detection proposes joins (`orders.customer_id ⇔ customers.id`,
   with match %).
3. **Model.** The manifest sketch: entity cards (label editable, key column
   starred) joined by proposed relationship edges (type editable, direction
   flippable, match % on the edge). Single denormalized table offers the
   bipartite alternative as a toggle, not a fork. Every inference shows its
   reason on hover ("37/40 values unique", "96% overlap with customers.id").
   Agent proposals arrive here as diffs (added edge, changed key) with
   Accept/Reject per change.
4. **Preview.** Dry run on the sample: entity/relationship counts
   (`MATCH (n) RETURN labels(n), count(*)` equivalent per backend) plus up to
   ~200 sample nodes painted into a staging layer on the canvas (ringed,
   "preview" badge, discarded on close unless Run). No writes yet — the
   backend runs `EXPLAIN`-style or temp-sample paths only.
5. **Run.** Batched import with live counts (rows/s, nodes, edges), pause /
   cancel, per-batch error quarantine (bad rows listed, import continues),
   then "Open as scene" (replaces scene with the import, undoable) or "Merge
   into scene". Completion reports durability (WAL checkpoint / commit).

## Worker contract (`import.worker.ts`)

All parsing/profiling off-thread; the UI thread never holds full files.

```ts
// requests (id-correlated, like OpfsRunner)
{ kind: "profile", source: FileMeta | { url } | { text }, sampleRows?: number }
{ kind: "infer", profiles: ColumnProfile[] }        // deterministic v1 heuristics
{ kind: "plan", model: GraphModel, batchRows?: number } // backend-neutral batch plan
// replies stream progress: { kind: "progress", rows, bytes } then { kind: "done", result }
```

- CSV/TSV: streaming delimiter sniffing (`,;\t|`), quote-aware, type
  inference over the sample (int → float → bool → datetime → string widening),
  distinct-count via HyperLogLog beyond 50k rows.
- JSON/JSONL: shape unification (object keys → columns; nested objects kept as
  JSON text with a note, mirroring the relate store's sanitize rule).
- Cancel is first-class: terminating the worker mid-batch is always safe
  (batches are idempotent by key; rerun skips existing keys with `MERGE`
  semantics per backend).

## Model inference v1 (deterministic)

1. **Types**: widen across the sample; report confidence + counter-examples.
2. **Keys**: distinct-ratio ≥ 0.98 + non-null → key candidate, ranked.
3. **Entities**: one per file by default; categorical columns (distinct ≤ 24
   and ≤ 5% of rows) propose split-out entities with the column becoming the
   edge.
4. **Joins**: pairwise column overlap (sampled, exact on keys): overlap ≥ 90%
   both ways → relationship proposal, direction from key side.
5. **Bipartite alternative**: for single files, always offer "rows-as-edges"
   as a toggle with its own counts.
6. Everything uncertain becomes an **agent question**, not a guess: the modal
   lists open decisions ("`region` as entity or property?") that the human or
   agent resolves.

## Backend loaders (per app, ≤500 lines each)

Common interface in core (`Importer`): `plan(model) → batches`,
`runBatch(batch, onProgress)`, `rollbackImport(importId)` (best effort),
`capabilities` (max batch rows, tx support, server-side CSV?).

- **Relate** (`relate-import.ts`): `UNWIND $rows` batches (default 2000 rows —
  one WAL fsync per autocommit, well under the 256 MB value cap), `MERGE` on
  keys for idempotency, node batches before edge batches, temp-id remap like
  `sync()`. Against `serve`, URL sources may use server-side `LOAD CSV` when
  the capability flag allows. Durability note surfaced for large runs.
- **Dgraph** (`dgraph-import.ts`): batched JSON mutations (blank-node ids per
  batch, remap chained across batches), schema pre-creation from the model
  (one `/alter` up front, reusing `SchemaDraft`), past ~100k rows the modal
  recommends the live-loader handoff and generates its input files.

## Server-side LOAD CSV recipe (Relate, Slice 4)

When `ImporterCaps.loadCsv` is true (desktop sidecar or shared `serve`
targets — never WASM/OPFS), large CSV sources skip the browser worker
and stream through the engine instead:

1. Stage the file where the engine sees it: desktop sidecars read the
   user's picked path directly; shared servers need an `https://` URL.
2. Profile first (worker sniff on headers + a pasted sample), then emit
   one `LOAD CSV WITH HEADERS FROM $url AS row` per entity with the
   model's key as the `MERGE` key — same idempotency contract as the
   worker path.
3. Relationships resolve through a second pass over the pair source,
   matching on the merged keys; counts must equal the worker preview
   before the run commits.
4. The modal shows the engine-side row counter (via `stats`) instead of
   chunk progress; cancel maps to the query kill switch where served.

The flag ships in Slice 4; modal UI that prefers it for past-cap files
follows with the Slice 5 import tools.

## MCP contract (agents in action)

New tools on the canvas/database MCP servers (namespaced `import.*`):

| Tool | What the agent gets |
|---|---|
| `import.profile` | column profiles + key/join candidates for staged sources |
| `import.propose_model` | submits a model diff into the modal (human reviews) |
| `import.preview` | dry-run counts + staging-layer sample on the canvas |
| `import.run` | starts the run (requires approval unless pre-approved) |
| `import.status` / `import.cancel` | progress stream, pause/cancel |

Flow: the agent stages sources, calls `propose_model`, and the human sees the
manifest sketch with agent diffs highlighted. Approval is per-run, scoped to
the previewed counts ("import 41,203 nodes / 58,911 edges as proposed?").
Progress streams to both the modal and the agent. The agent may never widen
scope mid-run (new files, new labels) without a fresh proposal.

## File plan (app-core unless noted)

- `src/import/types.ts` — profiles, model, batches, capabilities (~150)
- `src/import/worker-client.ts` — id-correlated worker RPC (~120)
- `src/import/import.worker.ts` — parser + profiler + inference (~450)
- `src/import/ImportModal.tsx` — shell + step state (~300)
- `src/import/ModelCanvas.tsx` — interactive model graph, data sidebar, key-type-value editors
- `src/import/model.ts` — pure helpers (naming, coercion, validation, normalization)
- `src/import/RunPanel.tsx` — progress, quarantine, completion (~200)
- `apps/*/src/store/*-import.ts` — backend loaders (~300 each)
- MCP tools land with the canvas-MCP server (see `docs/mcp-plan.md`)

## Phasing

- **v1**: modal + CSV + single file + manual mapping + preview + run (both
  crafts). No inference beyond types/keys.
- **v2**: multi-file joins, JSON/JSONL, bipartite toggle, quarantine.
- **v3**: agent-driven (`propose_model` diffs, approvals, progress stream).
