# Architecture examples

## “Map this repo's architecture”

```
list_projects
create_project({label:"Architecture — <repo>"})   # desktop: pick a folder
open_project({id})
get_schema
# stage nodes/edges from the scan
create_node({type:"Repository", label:"<repo>", props:{path:"/"}})
create_node({type:"Package", label:"@app/core", props:{path:"packages/app-core", language:"ts"}})
create_node({type:"Library", label:"react", props:{name:"react", ecosystem:"npm", version:"19"}})
create_edge({source:repo, target:pkg, pred:"CONTAINS"})
create_edge({source:pkg, target:react, pred:"DEPENDS_ON", props:{kind:"runtime"}})
sync_drafts({applySchema:true})
apply_layout({layout:"cluster"})
set_style({type:"Package", kind:"node", patch:{color:"#f59e0b", icon:"package", caption:"name"}})
set_style({type:"Library", kind:"node", patch:{color:"#38bdf8", icon:"box", caption:"name"}})
fit()
save_perspective({name:"Architecture — baseline"})
```

## “Where is this library used?”

```
get_scene({limit:500, includeProps:true})
# find the Library node and its USES/DEPENDS_ON inbound edges
select({ids:[libraryId]})
run_algorithm({kind:"ego"})
open_inspector({id:libraryId})
set_status({message:"react is used by 12 packages; see highlighted neighbours"})
```

## “Show the dependency hotspots”

```
run_algorithm({kind:"betweenness"})
get_analysis
save_perspective({name:"Dependencies — brokers"})
# or communities for package clusters
run_algorithm({kind:"communities"})
save_analysis_groups()
```

## “Record what the agent changed”

```
create_node({type:"Agent", label:"claude-code", props:{model:"...", session:"..."}})
create_node({type:"Task", label:"refactor bridge client", props:{status:"done", summary:"..."}})
create_edge({source:fileNode, target:task, pred:"GENERATED_BY"})
create_edge({source:task, target:pkgNode, pred:"RELATES_TO"})
sync_drafts({applySchema:true})
set_status({message:"Recorded agent task in Architecture — <repo>"})
```

## “Keep the graph current after a change”

```
get_scene({limit:500})
get_node({id:fileId})
update_node({id:fileId, set:{status:"changed", lastSeen:"2026-11-15"}})
create_edge({source:fileId, target:newLibId, pred:"IMPORTS", props:{where:"src/x.ts:12"}})
sync_drafts({applySchema:true})
save_perspective({name:"Architecture — current"})
```
