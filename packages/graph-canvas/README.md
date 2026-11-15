# @graph-craft/canvas

Database-agnostic graph canvas: the WebGL/Canvas2D engine plus the React wrapper. No backend imports allowed.

- `src/engine/` — the split engine (13 modules, one `EngineState`)
- `src/react/` — `GraphCanvas` component + handle
- `src/sim/` — force simulation + layout worker
- `src/style/` — themes, palettes, shaders
- `src/geom/` — geometry + geo helpers
- `src/model/` — public types + internal model
