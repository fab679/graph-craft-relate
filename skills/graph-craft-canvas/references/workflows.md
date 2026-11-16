# Workflows

Every workflow assumes the app is running, you are logged in, and you have
called `get_canvas_state` at least once. Before creating anything, read
`get_scene`/`get_schema`/`get_drafts` and reuse existing types/nodes; a retry
should not create duplicates. See
[`agent-reliability.md`](agent-reliability.md) for revision, timeout, and
recovery rules.

## 1. Show the current graph to the human

```
get_canvas_state
list_perspectives
open_perspective({name})        # or run_search / load_sample
apply_layout({layout:"atlas"})  # or force/tree/treeH/...
fit()
set_status({message:"Loaded <name> · N nodes · M relationships"})
```

If the scene is empty after a project switch, a perspective is the fastest
way back. `open_perspective` restores ids, positions, view, styles, groups,
notes, and analysis.

## 2. Build a graph from scratch (draft-first)

```
get_schema
create_node({type:"Person", label:"Ada", props:{name:"Ada", role:"Lead"}, x:0, y:0})
  → {ok:true, id:"tmp:...", label:"Ada"}
create_node(...) ×N
create_edge({source:tmpA, target:tmpB, pred:"KNOWS"}) ×M
get_drafts                         # confirm dirtyCount
sync_drafts({applySchema:true})    # returns {nodes,edges,edits,remap}
apply_layout({layout:"atlas"})
set_style({type:"Person", kind:"node", patch:{color:"#ef4444", icon:"person", caption:"name"}})
fit()
save_perspective({name:"<name>"})
set_status({message:"Built <name> · N nodes · M relationships"})
```

Rules:

- Keep the temp ids from `create_node`; use them for edges.
- After `sync_drafts`, temp ids are gone. Use `remap` or re-read the scene.
- New types/relationships need schema creation. `sync_drafts` without
  `applySchema` returns `schema_review_required`; inspect it and get approval.
- A node can connect only to nodes already on the canvas.
- `create_node` places new nodes at the viewport centre unless `x`/`y` are
  given; run a layout afterwards.

### 2a. Compact domain sample (seed → sync → style → show)

A movie-domain example; adapt labels/predicates/icons to the domain.

```
get_canvas_state
get_schema                          # reuse Movie/Person/Genre if present
movie   = create_node({type:"Movie", label:"The Matrix", props:{title:"The Matrix", year:1999}})
keanu   = create_node({type:"Person", label:"Keanu Reeves", props:{name:"Keanu Reeves"}})
genre   = create_node({type:"Genre", label:"Sci-Fi", props:{name:"Sci-Fi"}})
create_edge({source:keanu, target:movie, pred:"ACTED_IN"})
create_edge({source:movie, target:genre, pred:"IN_GENRE"})
sync_drafts({applySchema:true})     # → remap temp ids; re-read scene
set_style({type:"Movie", kind:"node", patch:{color:"#f59e0b", icon:"film", caption:"title"}})
set_style({type:"Person", kind:"node", patch:{color:"#38bdf8", icon:"person", caption:"name"}})
set_style({type:"Genre", kind:"node", patch:{color:"#a78bfa", icon:"tag", caption:"name"}})
set_style({type:"ACTED_IN", kind:"rel", patch:{color:"#64748b"}})
set_style({type:"IN_GENRE", kind:"rel", patch:{color:"#64748b"}})
apply_layout({layout:"atlas"})
fit()
save_perspective({name:"Movie sample"})
set_status({message:"Seeded The Matrix · 3 nodes · 2 relationships"})
```

`set_style` is **per type**, not a bulk `{node:{…}, relationship:{…}}` object.
One call per type/predicate; if it errors, read the message and retry the
per-call shape. A mutation timeout does not always mean failure: re-read
`get_scene`/`get_drafts` before repeating creates or syncs.

## 3. Load a sample or search results

```
get_canvas_state
load_sample()                       # sample graph (seeds if DB empty)
# or:
run_search({query:"Person acted in Movie", limit:100})
apply_layout({layout:"force"})
fit()
```

`run_search` uses the app search syntax. It adds matches to the scene; it
does not delete existing nodes. Text matching is case-insensitive.

Search forms:

- **Natural:** `Person acted in Movie`, `Person name "Tom Cruise" ACTED_IN Movie`,
  `Movie released 2014`, `Christopher Nolan directed Movie`.
- **Structural:** `(any)-(any)-(any)`, `(Person)-[:ACTED_IN]->(Movie)`.
- **Structural with terms:** `(Tom Cruise)-(ACTED_IN)-movies`,
  `(Keanu Reeves)-(acted_in)-(Movie)`, `(any)-(acted_in)-(any)`. A
  parenthesised term that is not a category becomes a text filter; a term that
  is a relationship type becomes the hop; a bare trailing term is matched as a
  category.

Use the **Time** panel (Timeline dock) for datetime ranges and playback, and
**Analyze → Radius search** for spatial radius filtering; the query bar itself
does not take arbitrary comparison or coordinate operators.

To isolate a group, select it (or `select({ids})`) and call
`keep_only()`; pass `ids` to skip the selection step. This only changes the
scene, not the database.

## 4. Find the most important nodes

```
get_scene({limit:200})
run_algorithm({kind:"pagerank"})
get_analysis()                      # info, last.stats, overlay, nodeStyles
select({ids:[top1, top2, top3]})
open_inspector({id:top1})
set_status({message:"Key players: ..."})
save_perspective({name:"Influence"})
```

Other useful kinds: `betweenness` (brokers), `degree` (hubs), `closeness`
(reach), `communities` (factions), `hits` (authorities/hubs), `cycles`
(loops), `kcore` (dense cores), `bridges` (cut edges), `ego` (neighbourhood),
`wave` (hops from selection), `radius` (geo radius; needs coordinates).

## 5. Investigate a path

```
get_scene()
select({ids:[from, to]})
run_algorithm({kind:"path", from, to})
# or:
set_analysis_ends({from, to, run:true})
get_analysis()                      # overlay.paths, info, stats
save_perspective({name:"Path A → B"})
```

Options for path: `directed`, `weightProp`, `weightMode` (`property` or
`distance`), `pathMaxHops`, `avoidSelection`. Distance routing needs
coordinates on both ends.

## 6. Style and lay out a scene

```
set_style({type:"Person", kind:"node", patch:{color:"#ef4444", icon:"person", caption:"name"}})
set_style({type:"Organization", kind:"node", patch:{color:"#f59e0b", icon:"building", caption:"name"}})
set_style({type:"Movie", kind:"node", patch:{caption:"title", imageProp:"poster"}})
set_style({type:"KNOWS", kind:"rel", patch:{color:"#64748b"}})
apply_layout({layout:"atlas"})
fit()
```

Caption/image rules:

- `caption` is a **property name** displayed as the node label: `name`, `title`,
  `id`, etc. It applies per **category** (`cat`), not per individual node.
- `imageProp` is a property whose value is an image URL. Accepted prefixes:
  `http:`, `https:`, `data:`, `blob:`, or `/`. Arrays use the first value.
- Check `get_schema().fields[type]` first; a missing property falls back to
  `name`/`title`/`label`/first property/id.
- For multi-label nodes, style by `cat` (the most specific label); set each
  category if the same caption should apply to all of them.
- Read back with `get_scene` (`label`), `get_node` (`caption`), and
  `get_view_state` (`style[type]`). Cross-origin images can taint PNG export;
  use local/data URLs or `export_svg`.
- If remote images do not appear, check the host is reachable and CORS-friendly
  from the app. Public image services can be blocked on some networks; use a
  reachable CORS-enabled host or a `data:` URI. The loader retries without CORS
  (display works, PNG export may be blocked).

Canvas icon names are the `ICONS` catalogue, not the app-chrome icons. Common
ones: `person`, `shield`, `building`, `pin`, `event`, `bank`, `card`, `key`,
`globe`, `home`, `clock`, `flag`, `box`, `link`, `search`, `star`, `tag`,
`file`, `camera`, `id`, `alert`, `chat`, `plane`, `ship`, `train`, `phone`,
`mail`, `server`, `database`, `cloud`, `network`, `lock`, `fingerprint`,
`radar`, `activity`, `settings`, `wrench`, `zap`, `battery`, `factory`,
`hospital`, `school`, `store`, `museum`, `tree`, `mountain`, `water`, `fire`,
`truck`, `bike`, `rocket`, `compass`, `route`, `video`, `mic`, `music`,
`image`, `film`, `bell`, `dollar`, `creditCard`, `wallet`, `cart`, `bag`,
`book`, `graduation`, `target`, `crosshair`, `location`, `check`, `close`,
`plus`, `minus`, `arrowRight`, `arrowLeft`, `arrowUp`, `arrowDown`, `info`,
`folder`, `package`, `document`, `palette`, `shapes`, `brush`, `layers2`.

Pick literal domain icons rather than a generic `star`:

- People → `person`; organizations → `building`/`factory`/`store`.
- Movies/media → `film`/`camera`/`video`/`mic`/`music`/`image`.
- Finance → `bank`/`card`/`dollar`/`wallet`/`creditCard`/`cart`/`bag`.
- Places → `pin`/`location`/`globe`/`compass`/`route`/`mountain`/`water`.
- Events → `event`/`clock`/`flag`; risk → `shield`/`alert`/`lock`.
- Infrastructure → `server`/`database`/`cloud`/`network`/`wrench`/`zap`.
- Documents → `file`/`document`/`book`/`folder`/`package`.
- Transport → `plane`/`ship`/`train`/`truck`/`bike`/`rocket`.

## 7. Group nodes and collapse them

```
get_scene()
select({ids:[...]})
create_group({nodeIds:[...], name:"Faction A"})
get_groups()
collapse_group({id})
expand_group({id})
update_group({id, name:"Faction A (core)", color:"#22c55e", visibility:"bubbleOff"})
delete_group({id, confirm:"Faction A (core)"})
```

`save_analysis_groups` converts algorithm result groups into user groups and
clears the overlay.

## 8. Save and restore perspectives

```
set_notes({notes:"Crime syndicate overview; PageRank highlight"})
save_perspective({name:"Overview"})
list_perspectives()
open_perspective({name:"Overview"})
export_perspective({name:"Overview"})   # JSON text
import_perspective({scene: exported})
delete_perspective({name:"Overview", confirm:"Overview"})
```

Perspectives are project-scoped. Save before a big relayout or analysis run so
you can return to the human's view.

## 9. Projects and boards

```
list_projects()
get_project({id})                  # or omit id for the open project
navigate({route:"projects"})       # show the ledger to the human
open_project({id})                 # switch to a project and its canvas
navigate({route:"canvas"})
```

Project commands work on every board. Canvas commands require the canvas
board. Deleting the open project switches to another project first; deleting
the only project is refused.

## 10. Display-only actions

```
set_panel({panel:"analyze"})       # open the Analyze panel
set_panel({panel:null})
open_inspector({id})
open_edge({source,target,pred})
close_inspector()
navigate({route:"projects"})
set_status({message:"Running communities…"})
```

These never change graph data. Use them to show the human what you found.

## 11. Clean up

```
get_drafts()
discard_drafts({confirm:true})     # drop staged work
# or keep it:
sync_drafts({applySchema:true})
```

For a test node that was already synced, `delete_node({id, confirm:"<caption>"})`.
For a test edge, `delete_edge({source,target,pred,confirm:true})`.

## 12. Export

```
export_png()                       # image content
export_svg()                       # SVG text
export_perspective({name?})        # JSON
```

`export_png` can fail with `export_failed` when cross-origin images taint the
canvas. `export_svg` is always available.
