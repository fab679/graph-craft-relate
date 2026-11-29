# Projects, boards, and perspectives

## Projects

A project is one graph database plus its scoped scenes, drafts, and view
preferences. One project is open at a time.

`list_projects` is paginated (`limit` default 100, max 1000; `offset` default
0). Page until a call returns fewer than `limit` rows. It returns:

```json
[
  {"id":"/home/me/Graphs/Investigation","kind":"path","label":"Investigation","detail":"/home/me/Graphs/Investigation","current":true},
  {"id":"/home/me/Graphs/Movies","kind":"path","label":"Movies","detail":"/home/me/Graphs/Movies","current":false}
]
```

Kinds:

| Kind | Meaning |
|---|---|
| `path` | Folder project (`graph/` store + `files/`, `project.json`). |
| `bundle` | Standalone `.rl` file opened in place. |
| `opfs` | Browser durable store (`opfs:name`). |
| `endpoint` | Shared `relate serve` URL / named Alpha connection. |
| `memory` | `:memory:` scratch (this tab/run). |

`get_project({id?})` returns the ref, `current`, and DB `info`
(`nodes`, `rels`, `bytes`). DB counts may differ from the canvas scene: the
scene can hold a subset, and unsynced drafts are not in the DB.

### Open / create / rename / duplicate / delete

- `open_project({id})` — registry-validated. Switches the app to the project
  and its canvas. Never invent an id; list first.
- `create_project({label})` — starts empty. On desktop the app opens a native
  folder picker, so an agent call may wait for a human and can time out. On
  web/OPFS it creates a named store immediately.
- `rename_project({id,label})` — path/bundle projects rename the directory;
  the id changes. Re-list afterwards. Renaming the open project stops its
  sidecar first.
- `duplicate_project({id,label})` — desktop only; clones the store into a new
  project dir.
- `delete_project({id,name})` — `name` must be the exact label. Deleting the
  open project switches to another project first (the store closes its
  sidecar and removes the folder); deleting the only project is refused.
  Project ids are validated against the registry, and deletion only touches
  recognizable project folders.

### Boards

The app has four boards: `canvas`, `projects`, `data`, `settings`.

- `navigate({route})` shows one; it works from any board.
- Project tools work on every board.
- Canvas tools require the canvas board; otherwise `canvas_not_ready`.
- `get_canvas_state.board` tells you where the app is.
- `open_project` also lands on the canvas.

## Perspectives (saved scenes)

A perspective stores the scene ids, positions, view, layout, styles, groups,
notes, and analysis. They are project-scoped and live in the project's scoped
storage.

| Tool | Use |
|---|---|
| `list_perspectives` | Summaries: name, node count, version, hasView/hasAnalysis/hasGroups. |
| `get_perspective({name})` | Full JSON for inspection or export. |
| `open_perspective({name})` | Restore the scene, view, styles, groups, notes, and analysis. |
| `save_perspective({name?})` | Save the current scene under an explicit name. |
| `set_notes({notes})` | Notes/provenance that ride along with the save. |
| `delete_perspective({name,confirm})` | Exact-name confirmation. |
| `export_perspective({name?})` | JSON text for a saved name, or the current scene. |
| `import_perspective({scene})` | Load a perspective object (must have `ids[]`); replaces the scene. |

### Why perspectives matter

The canvas **scene membership is not persisted** across a project switch or
app reload. The graph data remains in the database, but the canvas starts
empty. A perspective is the checkpoint that restores what the human was
looking at. Save one before:

- a big relayout,
- an analysis run,
- an import,
- handing the canvas to another agent,
- switching projects.

### Scene file shape

A perspective is a JSON object like:

```json
{
  "version": 2,
  "name": "Overview",
  "ids": ["4:rl-id:n0", "4:rl-id:n1"],
  "pos": {"4:rl-id:n0": [10, 20]},
  "view": {"x": 700, "y": 400, "k": 1.1},
  "layout": "atlas",
  "basemap": true,
  "hops": 1,
  "hideOthers": false,
  "hiddenTypes": [],
  "hiddenRel": [],
  "style": {"Person": {"color": "#ef4444", "icon": "person", "caption": "name"}},
  "relStyle": {"KNOWS": {"color": "#64748b"}},
  "groups": [],
  "collapsed": {},
  "groupVis": {},
  "selection": [],
  "notes": "provenance",
  "analysis": {"kind": "pagerank", "params": {}, "info": "...", "stats": {}, "result": {}}
}
```

`export_perspective` returns this; `import_perspective` accepts it. Older
versions (1/2) are imported best-effort.

## Multi-project etiquette

- Tell the human which project you are opening (`set_status`) and why.
- Save a perspective before switching if the current view matters.
- Do not delete a project unless the human explicitly asks for that exact
  project; the exact-label confirmation is there to prevent accidents.
- DB `info` counts are not canvas counts; do not use them to infer the scene.
