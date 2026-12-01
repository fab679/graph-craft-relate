# Changelog

## 0.1.14 — 2026-12-01

- Fix `bulk_create` edge `facets`: staged relationship properties are copied
  into the sync payload, so they persist to Relate and appear in `get_scene`
  and the edge inspector (BUG_REPORT #7).
- `bulk_create` accepts an empty `nodes` array for edge-only updates between
  existing nodes.

## 0.1.13 — 2026-11-30

- Physics: stronger repulsion, longer springs, and a grid-based collision pass
  keep node discs apart, so edges and labels stop stacking. Damping is heavier,
  per-tick speed is capped lower, and edits/dragging only reheat the simulation
  gently — the graph settles instead of wandering.
- Layout spacing increased across grid, tree, radial, concentric, circular,
  cluster, bipartite, and timeline layouts; static overlap relaxation uses a
  larger gap.
- Parallel relationships fan out with wider arcs, and a shared edge-geometry
  module keeps Canvas2D, WebGL, SVG export, and hit-testing consistent.
- Self-loops are now supported end to end: manual linking, agent `create_edge`,
  and `bulk_create` accept them; they render as loops above the node with an
  arrowhead and label, and are clickable.
- Rendering culls off-screen edges before stroking them.

## 0.1.12 — 2026-11-29

- Fix `bulk_create({sync:true})`: the one-shot import now passes its just-staged
  nodes and edges into the sync instead of reading uncommitted React state, and
  fails loudly if the nested sync writes nothing.
- Sync now includes drafts that are no longer scene members, so reopening a
  project with staged drafts no longer loses them.
- `list_projects` is paginated (`limit` default 100, max 1000; `offset`).
- The Projects page paginates at 10 rows with Previous/Next and a row range.
- Add `INSTALL_PROMPT.md`: a copy-paste prompt to build the app from source,
  install the six skills, and configure the canvas MCP on another machine.
- README: hackathon hero and product screenshots, build-from-source setup, demo
  store path, and a support link.

## 0.1.11 — 2026-11-27

- Dark-mode geo basemaps now draw the Esri Dark Gray **Reference** layer on top
  of the base tiles, restoring place labels, roads, and borders that the base
  layer intentionally omits. The dark base also draws at full opacity so its
  coastlines and roads stay visible. Light mode keeps OSM tiles.

## 0.1.10 — 2026-11-24

- Hover tooltips are capped at 420px (or the viewport on narrow screens) with
  ellipsis, so long property values no longer span a wide screen.
- Add `bulk_create` to the canvas MCP: many nodes and relationships in one
  draft-first call, with key/name/id edge resolution, dedupe, optional sync,
  and up to 10,000 nodes per call.
- The scene can render up to 10,000 nodes. Settings has **All (10k)** and
  **Subset (1k)** shortcuts; search, scene caps, and MCP limits follow.
- `get_project` reports live node/relationship counts for the open project
  instead of a pre-sync on-disk checkpoint.
- `bulk_create` renders up to the full 10,000-node scene cap by default; pass
  a smaller `limit` to import a subset. It waits briefly for a just-created
  project's schema instead of failing with “Schema not loaded”, and dedupes on
  category + name so a Person and a City called “Paris” both import.
- `dirty_board` responses now include `retryable` and a rebase hint; stale
  bridge files are removed with a clear “start Graph Craft Relate” message.
- Expanded the data-modeling skill with practical modeling rules, temporal and
  provenance patterns, anti-patterns, use-case shapes, and CSV/JSON bulk-import
  recipes with sources.

## 0.1.9 — 2026-11-18

- Node and relationship hover tooltips stay inside the canvas: width is capped
  to the viewport, long titles/properties are ellipsized, rows are limited to
  the available height, and the bubble is clamped to an 8px margin.
- Reviewed the open bug reports: the `dirty_board` response is the expected
  stale-revision guard (re-read the returned patch and rebase), and
  `bridge_unavailable` means the desktop app was not running. No code change
  needed for either; the tooltip issue is fixed and recorded in `BUG_REPORT.md`.

## 0.1.8 — 2026-11-16

- Add a **Default project folder** setting. New projects and MCP
  `create_project` calls create under this folder without opening a native
  folder picker. It defaults to `~/Documents/GraphCraftRelate`; existing
  installs already using that folder are seeded automatically.
- Settings → Default project folder has a path field and a **Choose…** button.

## 0.1.7 — 2026-11-16

- Scene import no longer filters the native file chooser to JSON MIME types.
  The chooser now shows `.graphcraftrelate` files (and JSON); the import still
  validates the selected file's content.
- Importing a scene with embedded snapshot data now creates **draft** nodes and
  relationships, so the Sync button appears and Sync writes them into the
  project database (Schema/Legend then reflect the new types). Files without a
  snapshot keep the view-only path.
- Merge dedupes against nodes already on the canvas by id or category+caption,
  and skips relationships already present. Importing the same subgraph twice no
  longer clones it.
- The canvas MCP `import_perspective` accepts `mode: "merge"` and `asDrafts`;
  embedded data becomes drafts by default.
- Add bulk permanent delete: selected nodes (with their relationships) from the
  Focus panel/context menu, plus `delete_nodes` / `delete_edges` MCP tools.
- The relationship-naming prompt now appears at the midpoint of the two nodes
  being connected instead of at the bottom of the canvas.
- Fix the Save perspective button: React passed the click event as the scene
  name, so `buildScene` threw and nothing happened. The handler now passes no
  argument and ignores non-string names.
- Omarchy Super/Win combinations pass through to the window manager; the canvas
  no longer swallows modifier+Arrow/0/±/Enter.
- Scene file export shows “Choose where to save…” and uses an absolute default
  path for the native dialog.
- The Scenes panel explains why Save/PNG/SVG/Scene file are disabled on an
  empty canvas.

## 0.1.6 — 2026-11-16

- Omarchy keybindings no longer collide with the app: Super/Win combinations
  are left to the window manager, and the canvas no longer swallows
  modifier+Arrow/0/±/Enter. Bare app shortcuts still work when the app is
  focused.
- Saving a scene file now shows “Choose where to save…” immediately and uses an
  absolute default path for the native dialog, so a GTK chooser cannot fail
  silently on a bare filename.
- The Scenes panel explains why Save/PNG/SVG/Scene file are disabled when the
  canvas is empty.

## 0.1.5 — 2026-11-16

- **Keep only selected** clears every unselected node from the scene in one
  step. It is in the node context menu and background menu, the Focus panel
  (“Keep only”), and each group’s “Only” button (show just that group).
- The Omarchy mark now uses the supplied Omarchy logo and takes the active
  theme accent, including in the dock and on the Projects page.
- Canvas MCP adds `keep_only({ids?})`: keep the given nodes (or the current
  selection) and clear the rest of the scene. Skills document it alongside
  `add_to_scene`/`remove_from_scene` and the three search forms.

## 0.1.4 — 2026-11-16

- Search is case-insensitive: `interstellar`, `Interstellar` and
  `INTERSTELLAR` now match the same titles, names, relationship properties and
  suggestion values.
- Pattern search accepts terms inside the structural form:
  `(Tom Cruise)-(ACTED_IN)-movies`, `(Keanu Reeves)-(acted_in)-(Movie)`, and
  `(any)-(acted_in)-(any)`. A parenthesised term that is not a category
  becomes a text filter; a term that is a relationship type becomes the hop;
  a bare trailing term is matched as a category.
- Skills document the three search forms plus when to use the Time panel
  (datetime ranges) and Radius search (spatial) instead of the query bar.

## 0.1.3 — 2026-11-16

- Fix the Groups panel button: the click event was being passed as the node-id
  list, so “Group N selected nodes” did nothing.
- Search understands structural patterns such as `(any)-(any)-(any)` and
  `(Person)-[:ACTED_IN]->(Movie)` in addition to natural-language patterns.
- Default search/render cap is now 1000 nodes (was 100); the scene cap and MCP
  limits follow. Settings still lets you lower it.
- Omarchy systems get an Omarchy theme control with the Omarchy logo in the
  dock and on the Projects page; it toggles follow mode and is hidden
  elsewhere.
- Saving a scene file now opens the native save-location picker on desktop
  (browser builds still download).
- Scene import accepts `.graphcraftrelate` and `.perspective.json` in the file
  picker.
- Skills document relationship properties (facets) for datetime windows,
  weights/costs, confidence/provenance, and role/context.
- Node and relationship creation keep their type/property/name prompts;
  relationship names are required before drawing.

## 0.1.2 — 2026-11-15

- Settings shows the running app version in an About section.
- The legend stays anchored when the node/relationship inspector opens; the
  inspector sits beside it instead of covering it.
- The inspector can be dragged anywhere in the canvas by its header, clamped
  to the scene; a new selection resets it.
- The skills package (0.1.1+) bundles the canvas MCP and its installer sets up
  MCP for detected Graph Craft agents. This release uses the 0.1.2 bundle.
- The installer configures Cursor, Windsurf, opencode, VS Code, Claude Code,
  Codex, Copilot, and Muse, and reports other detected MCP-capable tools
  without installing them.
- MCP setup copy points at the bundled skills-package launcher.

## 0.1.1 — 2026-11-15

- Omarchy theme changes are event-driven (filesystem watcher) and refresh
  immediately; all UI text accents follow the Omarchy accent.
- Omarchy theme is still polled every 30s as a fallback.
- Follow stock Omarchy themes by slug (e.g. `catppuccin-latte`) and infer
  light/dark from the background when `mode` is absent, so white and black
  themes switch correctly.
- Repair low-contrast Omarchy palettes: muted and accent text are lifted
  toward the theme foreground when they would be unreadable (e.g. The Matrix's
  `#2A2A2A` muted on black).
- Fix project opening in the packaged app: allow the Tauri webview origin on
  the loopback sidecar (`--origin *`; auth still required), so CORS no longer
  makes a healthy `relate serve` look like a dead sidecar.
- Pass the sidecar credential through `RELATE_AUTH` instead of argv, so it
  does not appear in process listings or crash output.
- Sidecar startup validates loopback ports and fails fast when `relate serve`
  exits, instead of waiting 10–15 seconds per attempt. Startup errors include
  the sidecar's stderr (for example `storage locked`) so the cause is visible.
- Grant the window close/destroy permissions: the unsaved-changes guard was
  allowed to intercept the close but not to call `window.close()`, so the
  window could become unclosable. A 30-second escape hatch backs this up.
- Pattern search now sees relationships for multi-label Neo4j imports: schema
  edges expand every endpoint label instead of only `labels()[0]`, so a
  `Decision`/`Process`/`Outcome` category offers its relationships.
- Arch package dependency corrected to `libappindicator`; direct Arch package
  attached to the v0.1.0 release.

## 0.1.0 — 2026-11-15

- First private-beta desktop release for Relate.
- Local-first projects, perspectives, groups, layouts, analysis, and exports.
- Canvas MCP with 81 tools, read scope, typed errors, confirmations, and
  draft-first writes.
- Relate database MCP and agent setup.
- Neo4j/Aura import through standard Bolt URIs or the HTTP Query API, with
  multi-label display categories and an `import_neo4j` MCP tool.
- Image/caption properties, Lorem Picsum/Unsplash-style remote images, and
  multi-label-aware legend colors.
- Signed in-place updates for AppImage, macOS, and Windows; package-manager
  updates for deb/rpm/AUR.
- Omarchy theme/accent follow mode (shown only on Omarchy systems).
- Production packaging: Linux AppImage/deb/rpm, macOS DMG, Windows NSIS/MSI,
  Arch AUR package, GitHub Pages product/install page.
- `graph-craft-relate-skills` npm package with six agent skills.
- Relate telemetry disabled for app-spawned sidecars.
