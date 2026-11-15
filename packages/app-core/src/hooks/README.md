# hooks/

One hook per concern, explicit params, no backend imports:

| Hook | Owns |
|---|---|
| `useTheme` | theme/accent/panel + persistence |
| `useScene` | schema, ids/undo, hydration, selection, inspector |
| `useCanvasUi` | tool, layout, visibility, styles |
| `useGroups` | user groups, collapse, visibility |
| `useDerived` | canvas inputs, filters, lite graphs, colours |
| `useAlgorithms` | analysis runs + overlays |
| `useDrafts` | unsynced work + sync + schema review |
| `useScenes` | saved scenes, links, export |
| `useShortcuts` | global keyboard map |
