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

### 1. `dirty_board` during automated draft merge (canvas MCP)
- **Date / agent:** 2026-11-18 17:xx EAT / OpenCode (iceman-free, opencode)
- **Area:** canvas MCP, sync/dirty-revision handling
- **Reproduce:** Project `/home/picard/Documents/GraphCraftRelate/Mathew` ("Mathew", path project). 1) Open project; load baseline scene via `run_search` queries; `get_canvas_state`/`get_scene` showed 79 nodes / 133 edges on canvas (rev observed earlier: `1867028323`). 2) In one `execute` script, create draft nodes (`create_node`) for Phase 3 delta (UD04, UD10, 27 Actors) and attempt to `sync_drafts`; script was interrupted mid-flow with `dirty_board` after UD04 was staged. 3) Follow-up `get_canvas_state`/`get_drafts` showed pending draft UD04.
- **Expected vs actual:** Expected sequential draft creation/sync in a single automated flow to proceed consistently (or provide actionable recovery context). Actual: `dirty_board` error interrupted the flow; one draft (`tmp:bloommwl0hora1`, UD04) remained staged while other intended creates/syncs had not completed.
- **Evidence:** Error: `{"error":"dirty_board","message":"dirty_board","patch":{"analysis":{"groupCount":0,"hasResult":false,"info":"","kind":"path","resultKind":null,"running":false},"board":"canvas","dirty":1,"groups":0,"hiddenRel":[],"hiddenTypes":[],"layout":"force","perspectives":0,"project":"/home/picard/Documents/GraphCraftRelate/Mathew","projectLabel":"Mathew","route":"#/","sceneEdges":133,"sceneNodes":80,"selection":["tmp:bloommwl0hora1"],"theme":"dark","view":{"k":1.1700794542746884,"x":837.3569887205973,"y":492.4203568906424}}}`. Subsequent state: `rev:-20007004`, `dirty:1`, `sceneNodes:80/sceneEdges:133`, draft added `UD04` (`tmp:bloommwl0hora1`). Later `sync_drafts` succeeded; merge completed to 108 nodes / 203 edges.
- **Environment:** 2026-11-18, Graph Craft Relate canvas MCP (desktop app), project `/home/picard/Documents/GraphCraftRelate/Mathew`. App/MCP version not queried.
- **Impact / workaround:** Task briefly blocked mid-merge. Workaround: re-read `get_canvas_state`/`get_drafts`/`get_scene`, `sync_drafts` pending draft, then resumed idempotently (create missing UD10/Actors, sync, create 70 edges, sync) to reach final 108/203 and save perspective.

### 2. `bridge_unavailable` (stale bridge file) prevented canvas project verification
- **Date / agent:** 2026-11-18 ~17:57 EAT / OpenCode (iceman-free, opencode)
- **Area:** canvas MCP, desktop bridge/app availability
- **Reproduce:** With current canvas context on `/home/picard/Documents/GraphCraftRelate/Mathew-Project-Map`, called `tools["graph-craft-canvas"].get_project({ id: "/home/picard/Documents/GraphCraftRelate/Mathew" })` to verify Mathew project counts after Neo4j sync check.
- **Expected vs actual:** Expected project info/counts to be returned (or app to be reachable if running). Actual: call failed with `bridge_unavailable` indicating desktop app not running / stale bridge file.
- **Evidence:** Error: `{"error":"bridge_unavailable","message":"Desktop app not running (stale bridge file)"}` (2026-11-18).
- **Environment:** 2026-11-18, Graph Craft Relate canvas MCP; projects `/home/picard/Documents/GraphCraftRelate/Mathew` and `/home/picard/Documents/GraphCraftRelate/Mathew-Project-Map`. App/MCP version not queried.
- **Impact / workaround:** Could not re-verify Graph Craft `Mathew` project state via canvas at that moment. Workaround: verified live Neo4j Aura state directly (HTTP Query API v2) — 108 nodes / 203 rels, UD04/UD10, 27 Actors, 70 delta rels — which matched the earlier merged Graph Craft state; noted bridge limitation in response. Re-verify canvas side when desktop app is running.

## Resolved

_None yet._

### 3. Hover tooltip overflows the canvas viewport (resolved 0.1.9)
- **Date / agent:** 2026-11-18 / Claude Code (auto[1m])
- **Area:** canvas UI / tooltip rendering
- **Reproduce:** Hover a node near any canvas edge, especially one with long property values.
- **Expected vs actual:** Expected the tooltip to stay inside the canvas and truncate long values. Actual: the bubble could extend past the left, right, top, or bottom edge; long values made the bubble wider than the viewport because `tip()` only flipped once and never clamped.
- **Evidence:** `packages/graph-canvas/src/engine/render-overlay.ts`, `tip()`: width was `wMax + 24` with no viewport cap, and x/y were only flipped when they overflowed.
- **Environment:** Graph Craft Relate 0.1.8, desktop AppImage.
- **Impact / workaround:** Tooltip text was clipped or off-screen. Fixed in 0.1.9: cap width to the viewport, ellipsize title/subtitle/rows, clamp x/y to an 8px margin, and limit rows to the available height.
