# BUG_REPORT — Graph Craft Relate

Issues found in Graph Craft Relate by agents working on this project. Append one
entry per issue; update an existing entry for follow-ups instead of duplicating.

## Format

- **Date / agent:** when, and which agent + model
- **Area:** canvas, MCP, sync, projects/scenes, analysis, export, database, UI
- **Reproduce:** exact steps or tool calls, in order
- **Expected vs actual:**
- **Evidence:** error text, revision/`base_rev`, timestamps, log paths or screenshots
- **Environment:** app/MCP version, project path
- **Impact / workaround:** whether the task was blocked, and what was done instead

## Open

### 1. `dirty_board` during automated draft merge (canvas MCP) — resolved 0.1.10
- **Date / agent:** 2026-11-18 17:xx EAT / OpenCode (iceman-free, opencode)
- **Area:** canvas MCP, sync/dirty-revision handling
- **Reproduce:** Project `/home/picard/Documents/GraphCraftRelate/Mathew` ("Mathew", path project). 1) Open project; load baseline scene via `run_search` queries; `get_canvas_state`/`get_scene` showed 79 nodes / 133 edges on canvas (rev observed earlier: `1867028323`). 2) In one `execute` script, create draft nodes (`create_node`) for Phase 3 delta (UD04, UD10, 27 Actors) and attempt to `sync_drafts`; script was interrupted mid-flow with `dirty_board` after UD04 was staged. 3) Follow-up `get_canvas_state`/`get_drafts` showed pending draft UD04.
- **Expected vs actual:** Expected sequential draft creation/sync in a single automated flow to proceed consistently (or provide actionable recovery context). Actual: `dirty_board` error interrupted the flow; one draft (`tmp:bloommwl0hora1`, UD04) remained staged while other intended creates/syncs had not completed.
- **Evidence:** Error: `{"error":"dirty_board","message":"dirty_board","patch":{"analysis":{"groupCount":0,"hasResult":false,"info":"","kind":"path","resultKind":null,"running":false},"board":"canvas","dirty":1,"groups":0,"hiddenRel":[],"hiddenTypes":[],"layout":"force","perspectives":0,"project":"/home/picard/Documents/GraphCraftRelate/Mathew","projectLabel":"Mathew","route":"#/","sceneEdges":133,"sceneNodes":80,"selection":["tmp:bloommwl0hora1"],"theme":"dark","view":{"k":1.1700794542746884,"x":837.3569887205973,"y":492.4203568906424}}}`. Subsequent state: `rev:-20007004`, `dirty:1`, `sceneNodes:80/sceneEdges:133`, draft added `UD04` (`tmp:bloommwl0hora1`). Later `sync_drafts` succeeded; merge completed to 108 nodes / 203 edges.
- **Environment:** 2026-11-18, Graph Craft Relate canvas MCP (desktop app), project `/home/picard/Documents/GraphCraftRelate/Mathew`. App/MCP version not queried.
- **Impact / workaround:** Task briefly blocked mid-merge. Workaround: re-read `get_canvas_state`/`get_drafts`/`get_scene`, `sync_drafts` pending draft, then resumed idempotently (create missing UD10/Actors, sync, create 70 edges, sync) to reach final 108/203 and save perspective.
- **Follow-up (2026-11-18, OpenCode/iceman-free, updated app):** Retested in new project `/home/picard/Documents/GraphCraftRelate/Bug-Test-OpenCode-2026-11-18` with a similar draft flow (`create_node` x5 → `sync_drafts` → `create_edge` x4 → `sync_drafts`). Completed successfully (5 nodes / 4 edges, `dirty:0`) with no `dirty_board` observed in this run. Not reproduced on current update; keep monitoring for recurrence under heavier/longer scripted flows.
- **Follow-up stress test (2026-11-18, same project/app):** Ran heavier scripted flow: 3 batches × 20 nodes with sync after each batch; 64 chain edges synced in chunks (20/20/20/4); +10 extra nodes synced; +10 extra edges synced. Completed without `dirty_board` (final totals in test project: 75 nodes / 78 edges, `dirty:0`). Still not reproduced on updated app in this stress run.

### 2. `bridge_unavailable` (stale bridge file) prevented canvas project verification — resolved 0.1.10
- **Date / agent:** 2026-11-18 ~17:57 EAT / OpenCode (iceman-free, opencode)
- **Area:** canvas MCP, desktop bridge/app availability
- **Reproduce:** With current canvas context on `/home/picard/Documents/GraphCraftRelate/Mathew-Project-Map`, called `tools["graph-craft-canvas"].get_project({ id: "/home/picard/Documents/GraphCraftRelate/Mathew" })` to verify Mathew project counts after Neo4j sync check.
- **Expected vs actual:** Expected project info/counts to be returned (or app to be reachable if running). Actual: call failed with `bridge_unavailable` indicating desktop app not running / stale bridge file.
- **Evidence:** Error: `{"error":"bridge_unavailable","message":"Desktop app not running (stale bridge file)"}` (2026-11-18).
- **Environment:** 2026-11-18, Graph Craft Relate canvas MCP; projects `/home/picard/Documents/GraphCraftRelate/Mathew` and `/home/picard/Documents/GraphCraftRelate/Mathew-Project-Map`. App/MCP version not queried.
- **Impact / workaround:** Could not re-verify Graph Craft `Mathew` project state via canvas at that moment. Workaround: verified live Neo4j Aura state directly (HTTP Query API v2) — 108 nodes / 203 rels, UD04/UD10, 27 Actors, 70 delta rels — which matched the earlier merged Graph Craft state; noted bridge limitation in response. Re-verify canvas side when desktop app is running.
- **Follow-up (2026-11-18, OpenCode/iceman-free, updated app):** Retested while desktop app/bridge was responsive: `get_project({id:"/home/picard/Documents/GraphCraftRelate/Mathew"})` returned successfully and canvas operations worked in `/home/picard/Documents/GraphCraftRelate/Bug-Test-OpenCode-2026-11-18`. Original "stale bridge file / app not running" condition not reproducible in current updated running state.

### 4. `get_project` returns stale node/relationship counts after `sync_drafts` — resolved 0.1.10
- **Date / agent:** 2026-11-23 / Claude Code (auto[1m])
- **Area:** projects/scenes, canvas MCP
- **Reproduce:** Project `/home/picard/Documents/GraphCraftRelate/Movies-Graph` ("Movies Graph", path project). 1) `get_project()` before changes → `info:{bytes:16878,nodes:16,rels:15}`, `updatedAt:1795459073558`. 2) Stage `create_node` ×34 (8 Movie, 7 Genre, 19 Person) and `create_edge` ×40, then `sync_drafts()` → `{nodes:34,edges:40,ok:true}` with remap to `4:rl-id:n16`–`n49`. 3) Call `get_project()` twice, ~2 minutes apart, after a successful `run_algorithm({kind:"communities"})`.
- **Expected vs actual:** Expected `get_project().info` to reflect the post-sync DB (50 nodes / 55 rels) with a newer `updatedAt`. Actual: both post-sync calls returned the identical pre-sync payload — `{"info":{"bytes":16878,"nodes":16,"rels":15},"updatedAt":1795459073558}` — while `get_canvas_state` reported `sceneNodes:50, sceneEdges:55`, `get_scene` reported `totalNodes:50, totalEdges:55`, and the Louvain run saw all 50 nodes.
- **Evidence:** Pre/post `get_project` JSON identical; `sync_drafts` result `{"edges":40,"edits":0,"nodes":34,"ok":true}`; `get_canvas_state` at `at:1795459410621`, `rev:-510762979`, `sceneNodes:50`, `sceneEdges:55`, `dirty:0`. Sync occurred between the two `get_project` reads.
- **Environment:** 2026-11-23, Graph Craft Relate desktop app canvas MCP; project `/home/picard/Documents/GraphCraftRelate/Movies-Graph` (path project, `graph/manifest.json`). App/MCP version not queried.
- **Impact / workaround:** Low — data writes were correct. `get_project` counts cannot be used to verify a sync; used `get_canvas_state`/`get_scene` totals and the analysis result instead. Likely a cached project-info record not invalidated on sync; suggest refreshing on sync/draft commit.
- **Fix (2026-11-24, Claude Code/auto[1m]):** Root cause was not a cache: `projects.info()` shells out to a second `relate info` process, which reads the on-disk checkpoint while the running `relate serve` still holds recent writes. For the open project, `RelateStore.liveCounts()` now counts nodes/relationships through the live store and `projects.info()` prefers those counts (falling back to the sidecar for closed projects and byte size).

### 6. `bulk_create({sync:true})` reports success but syncs nothing — resolved 0.1.12
- **Date / agent:** 2026-11-29 ~14:50 EAT / Claude Code (auto[1m])
- **Area:** canvas MCP, draft/sync
- **Reproduce:** Create a new empty project, then call the bridge command used by `bulk_create` once with a multi-node/multi-edge payload and `sync:true, applySchema:true`. In the film build this was project `Demo — Meridian / Fraud Network`; the payload had 37 nodes / 59 edges.
- **Expected vs actual:** Expected one call to stage and persist the import. Actual: the command returned `{ok:true, nodes:37, edges:59, skipped:[]}` but the nested sync returned `{ok:true, nodes:0, edges:0, note:"Nothing to sync"}`. `get_canvas_state` then showed `sceneNodes:0, sceneEdges:0, dirty:96`, and `get_project` still reported an empty database (`bytes:55`, no node/rel counts). A separate `syncDrafts({applySchema:true})` immediately afterwards wrote all 37 nodes / 59 edges and returned `dirty:0`.
- **Evidence:** One-shot result: `{"ok":true,"nodes":37,"edges":59,"sync":{"ok":true,"nodes":0,"edges":0,"note":"Nothing to sync"}}`; state after: `{sceneNodes:0, sceneEdges:0, dirty:96, rev:-2089067792}`; separate sync result: `{"ok":true,"nodes":37,"edges":59,"edits":0}`. Code path: `packages/app-core/src/app/useCanvasMcpCommands.ts:401-419` calls `drafts.bulkCreate` then immediately `drafts.syncForAgent`; the React `addedNodes`/`addedEdges` state has not committed yet when `syncForAgent` builds its draft.
- **Environment:** 2026-11-29, Graph Craft Relate 0.1.11 desktop, Linux; bridge canvas MCP. Projects: `Demo — Meridian / Fraud Network`, `Demo — Aegis / Nairobi Flood Response`, `Demo — Helix / Software Incident`, `Demo — Loom / Agent Memory`.
- **Impact / workaround:** Silent data loss for agents using the documented one-shot `bulk_create(sync:true)` import path; all four demo imports initially appeared populated on the canvas but persisted zero nodes. Workaround: call `bulk_create` with `sync:false`, wait for the draft state to commit, then call `sync_drafts({applySchema:true})` separately. Suggested fix: await a state flush (or pass the just-created arrays directly) before `syncForAgent`, and fail the one-shot call if its nested sync reports `nodes:0`/`edges:0` while drafts were added.
- **Follow-up (2026-11-29, same session):** A related state-restore case surfaced while switching demo projects. After staging a large import, switching projects and reopening the original project showed `sceneNodes:0` but `get_drafts` still listed all 40 nodes and 57 edges as added drafts; `sync_drafts` then reported `{nodes:0, edges:0}` because `syncForAgent` filters added nodes by the current scene membership (`p.ids.includes(n.id)`). The data was recoverable only by deleting and rebuilding the affected demo project. Expected: either restore staged nodes into the scene when their project reopens, or discard/clearly warn about drafts that are no longer scene members. Workaround: complete staging and sync in one uninterrupted session before switching projects.
- **Fix (2026-11-29, Claude Code/auto[1m]):** `bulkCreate` now returns the staged `newNodes`/`newEdges`; the MCP handler passes them plus the resulting ids into `syncForAgent`, so the one-shot call no longer depends on React having committed the draft state. It also throws if a nested sync writes zero nodes while drafts were staged. `doSync`/`syncForAgent` now sync all drafts for the project, not only drafts currently in `p.ids`, so reopening a project with staged drafts no longer loses them. Verified on 0.1.12: one `bulk_create({sync:true, applySchema:true})` staged and persisted 3 nodes / 2 relationships; `get_project` reported `nodes:3, rels:2`.

### 7. `bulk_create` edge `facets` are not persisted as relationship properties — resolved 0.1.14
- **Date / agent:** 2026-12-01 16:35 EAT / Claude Code (auto[1m])
- **Area:** canvas MCP, draft/sync, relationship properties, UI inspector
- **Reproduce:** Project `/home/picard/Documents/GraphCraftRelate/Model-Movies` ("Model — Movies", path project). 1) Create four model nodes (`Title`, `Person`, `Genre`, `Country`) and four edges with `bulk_create({sync:true, applySchema:true})`; the `ACTED_IN` edge included `facets:{via:"credits.csv: person_id + id", facet:"character", cardinality:"N:M"}`. 2) Re-read with `get_scene({includeProps:true})`; edge facets were absent. 3) Open the `ACTED_IN` edge with `open_edge`; the inspector read "No properties on this relationship yet." 4) Delete the edge and recreate it through `bulk_create` with `facets:{character:"Travis Bickle", source:"credits.csv → character"}` (using an existing node in `nodes` because `nodes:[]` fails validation). The create result echoed the facets and `sync:true` reported `{edges:1, ok:true}`, but the inspector still showed no properties and `get_scene({includeProps:true})` still returned the edge without facets.
- **Expected vs actual:** Expected relationship `facets` to persist as relationship properties and appear in the edge inspector. Actual: `bulk_create` accepts and echoes `facets`, and sync reports success, but neither `get_scene({includeProps:true})` nor the inspector shows them; the inspector reports no properties.
- **Evidence:** Initial model result: `newEdges:[{facets:{cardinality:"N:M", facet:"character", via:"credits.csv: person_id + id"}, pred:"ACTED_IN", ...}]`, sync `{edges:4, nodes:4, ok:true}`. Recreated result: `newEdges:[{facets:{character:"Travis Bickle", source:"credits.csv → character"}, pred:"ACTED_IN", source:"4:rl-id:n1", target:"4:rl-id:n0"}]`, sync `{edges:1, ok:true}`. `get_scene({includeProps:true})` edges payload contained only `{pred,source,target}`. Screenshot: `/home/picard/Documents/fabisch/movies/01b-acted-in-character.png` (inspector: "No properties on this relationship yet."). Revision after delete: `rev:-1016239737`; recreated at 2026-12-01 16:35 EAT.
- **Environment:** 2026-12-01, Graph Craft Relate 0.1.13 desktop, canvas MCP 0.2.0, Linux; project `/home/picard/Documents/GraphCraftRelate/Model-Movies`.
- **Impact / workaround:** Blocked showing a required `character` property in the model review before the movie import. Workaround: add the property manually with the inspector's `+ Property` control, or model the character as a node instead. The blog's data model is blocked on this property until it is added manually.
- **Fix (2026-12-01, Claude Code/auto[1m]):** `doSync` now copies facets carried on staged edges into the `edgeFacets` payload that `store.sync` writes; before, only facets edited through the inspector were included. Added `update_edge({source,target,pred,set,del})` so agents can add, edit, and remove relationship properties independently, and `bulk_create` now accepts `nodes: []` for edge-only updates. Verified on 0.1.14: a `bulk_create` edge with `{character, source}` persisted both facets to `get_scene`; `update_edge` changed `character`, added `note`, and removed `source`; an edge-only `REVIEWED` edge persisted `{stars: 5}`.

## Resolved

_None yet._

### 3. Hover tooltip overflows the canvas viewport (resolved 0.1.9, tightened 0.1.10)
- **Date / agent:** 2026-11-18 / Claude Code (auto[1m])
- **Area:** canvas UI / tooltip rendering
- **Reproduce:** Hover a node near any canvas edge, especially one with long property values.
- **Expected vs actual:** Expected the tooltip to stay inside the canvas and truncate long values. Actual: the bubble could extend past the left, right, top, or bottom edge; long values made the bubble wider than the viewport because `tip()` only flipped once and never clamped.
- **Evidence:** `packages/graph-canvas/src/engine/render-overlay.ts`, `tip()`: width was `wMax + 24` with no viewport cap, and x/y were only flipped when they overflowed.
- **Environment:** Graph Craft Relate 0.1.8, desktop AppImage.
- **Impact / workaround:** Tooltip text was clipped or off-screen. Fixed in 0.1.9: cap width to the viewport, ellipsize title/subtitle/rows, clamp x/y to an 8px margin, and limit rows to the available height.

### 5. Long hover text spans most of a wide screen (resolved 0.1.10)
- **Date / agent:** 2026-11-24 / Claude Code (auto[1m])
- **Area:** canvas UI / tooltip rendering
- **Reproduce:** Hover a node with a very long property value on a 1920px canvas.
- **Expected vs actual:** The 0.1.9 fix capped the bubble to the viewport, so on a wide screen it could still grow to almost the full width. Expected a compact tooltip capped at a readable max width.
- **Evidence:** `render-overlay.ts` `tip()` used `st.w - 16` as the cap.
- **Environment:** Graph Craft Relate 0.1.9, Linux.
- **Impact / workaround:** Readability. Fixed in 0.1.10: tooltip width is capped at 420px (or the viewport on narrow screens) with ellipsis.
