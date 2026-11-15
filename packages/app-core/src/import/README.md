# import/

Bulk file import (CSV/TSV/JSON/JSONL → graph), shared by both crafts:

| File | Owns |
|---|---|
| `types.ts` | sources, profiles, model, batches, `Importer` contract |
| `import.worker.ts` | parsing, profiling, deterministic inference, batch serving |
| `worker-client.ts` | id-correlated worker RPC |
| `ImportModal.tsx` | source → model → preview → run shell |
| `ModelCanvas.tsx` | interactive model graph + data sidebar + key-type-value editors |
| `model.ts` | pure model helpers: naming, coercion, validation, normalization |
| `RunPanel.tsx` | progress, quarantine, completion |

Backends plug in via `GraphStore.createImporter()` (`relate-import.ts`,
`dgraph-import.ts` in the apps). Design: root `docs/import-modal.md`.
