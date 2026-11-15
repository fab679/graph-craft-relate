# search/

Backend-neutral search: `parse.ts` (near-natural-language → `Pattern`, wildcard expansion) and `builder.ts` (step-by-step Bloom tokens → patterns). Compiling a `Pattern` to a query string is per-backend (`GraphStore.search`); per-backend behaviour arrives via `SearchCaps`.
