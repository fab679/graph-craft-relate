# Example prompts and call traces

Use these as patterns. Replace names/ids with what the live app returns.

## “What am I looking at?”

```
get_canvas_state
get_scene({limit:100, includeProps:false})
get_view_state
get_analysis
```

Then summarize: project, board, node/edge count, layout, selection, dirty
count, analysis kind/info.

## “Show me the project list”

```
navigate({route:"projects"})
list_projects
get_project
```

The Projects page is now visible to the human. Use `get_project` for DB counts
and `current`.

### “Go back to the graph”
`navigate({route:"canvas"})` or `open_project({id})`.

## “Load the syndicate view again”

```
list_perspectives
open_perspective({name:"Crime Syndicate — Atlas"})
fit()
set_status({message:"Loaded Crime Syndicate — Atlas"})
```

If the scene is empty after a project switch, this is the fastest restore.

## “Build a small graph”

```
create_node({type:"Person", label:"Ada", props:{name:"Ada", role:"Lead"}, x:0, y:0})
create_node({type:"Person", label:"Grace", props:{name:"Grace", role:"Engineer"}, x:0, y:0})
create_edge({source:tmpAda, target:tmpGrace, pred:"WORKS_WITH"})
sync_drafts({applySchema:true})
apply_layout({layout:"force"})
set_style({type:"Person", kind:"node", patch:{color:"#ef4444", icon:"person", caption:"name"}})
fit()
save_perspective({name:"Small graph"})
```

## “Who is the most connected?”

```
get_scene({limit:500})
run_algorithm({kind:"degree"})
get_analysis
select({ids:[topId]})
open_inspector({id:topId})
set_status({message:"Top degree: <label> (<score>)"})
```

## “Find factions”

```
run_algorithm({kind:"communities"})
get_analysis
save_analysis_groups()
get_groups
```

`save_analysis_groups` converts result groups into user groups and clears the
overlay. Delete test groups with `delete_group({id,confirm:name})`.

## “Show the shortest path”

```
get_scene
run_algorithm({kind:"path", from:startId, to:endId})
get_analysis
save_perspective({name:"Path"})
```

For weighted distance: `run_algorithm({kind:"path", from, to, params:{weightMode:"distance"}})`.
Both ends need coordinates.

## “Style it and lay it out”

```
set_style({type:"Person", kind:"node", patch:{color:"#ef4444", icon:"person", caption:"name"}})
set_style({type:"Organization", kind:"node", patch:{color:"#f59e0b", icon:"building", caption:"name"}})
set_style({type:"BOSS_OF", kind:"rel", patch:{color:"#ef4444"}})
apply_layout({layout:"tree"})      # vertical hierarchy
# or treeH, atlas, force, cluster, geo, timeline, bipartite
fit()
```

## “Show only certain things”

```
set_view_filters({hiddenTypes:["Account"], hiddenRel:["KNOWS"], hops:1, hideOthers:false, basemap:true})
get_view_state
```

Restore with empty arrays and defaults.

## “Make a group and collapse it”

```
select({ids:[a,b,c]})
create_group({nodeIds:[a,b,c], name:"Crew"})
get_groups
collapse_group({id})
expand_group({id})
delete_group({id, confirm:"Crew"})
```

## “Save this exact view”

```
set_notes({notes:"Overview for review"})
save_perspective({name:"Review — overview"})
```

Later: `open_perspective({name:"Review — overview"})`.

## “Export the canvas”

```
export_png()
export_svg()
export_perspective({name:"Review — overview"})
```

## “Undo / redo”

```
get_history
undo()
redo()
```

Scene history is cleared by `sync_drafts`.

## “Delete this test node”

```
get_node({id})
delete_node({id, confirm:"<caption or label>"})
```

Wrong confirmation returns `confirmation_mismatch` with the expected value.
Deleting a synced node is immediate and not scene-undoable.

## “Switch project and keep the current view”

```
set_notes({notes:"..."})
save_perspective({name:"Before switch"})
list_projects
open_project({id:otherId})
list_perspectives
open_perspective({name:"Before switch"})
```

## Agent etiquette prompts

- “Before a big relayout, `set_status` the human and save a perspective.”
- “If a write returns `dirty_board`, re-base on `patch`; don’t overwrite.”
- “Use `--scope read` for observation-only agents.”
- “Never delete a project/node/edge without the human’s explicit intent and
  the exact confirmation value.”
- “After `sync_drafts`, use the remap; temp ids are gone.”
