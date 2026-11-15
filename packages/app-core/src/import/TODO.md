# import TODO

- [x] v1: modal + CSV/TSV/JSON/JSONL + single/multi-file + inference + preview + run
- [x] Worker validated in Node (parse, profile, joins, categorical, counts)
- [x] Relate loader validated (MERGE idempotent, UNWIND batches)
- [x] Server-side `LOAD CSV` capability flag (Slice 4 gallery recipe)
- [ ] URL sources (fetch → worker) (Later)
- [ ] Open-decision UI: wire questions to model edits + agent proposals (Later)
- [ ] Preview staging layer on the canvas (ringed sample nodes, discarded) (Later)
- [ ] Cursor-based re-scan for files past the 200k-row worker cap (Later)
- [ ] MCP tools (`import.profile/propose_model/preview/run/status/cancel`) (Slice 5+)
- [ ] Dgraph loader live-fire test against Alpha (Slice 6 parity; needs `docker compose up` on a machine with Docker)
- [ ] Live-loader handoff generator past ~100k rows (dgraph) (Later)
- [ ] Re-enable data import UI (Scenes panel entry + search action) when CSV import ships; modal, canvas, worker, and loaders stay parked in place
