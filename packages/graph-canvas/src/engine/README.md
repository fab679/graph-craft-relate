# engine/

The split graph engine. `Engine.ts` owns the public API and one `EngineState`; every other module is pure functions over that state (split mechanically from the original 2509-line class — behaviour unchanged).

| File | Owns |
|---|---|
| `state.ts` | `EngineState` + `createState()` |
| `data.ts` | setData, groups, overlays, restyle |
| `camera.ts` | fit, zoom, pan, focus, positions |
| `layouts.ts` | static layouts, sim sync, geo |
| `render.ts` | frame loop (`frame`, `invalidate`) |
| `render-gl.ts` / `render-canvas.ts` | WebGL / Canvas2D passes |
| `render-back.ts` / `render-overlay.ts` | background + analysis overlays |
| `interaction.ts` | tools, picking, selection, drag |
| `assets.ts` | map tiles, images, icons |
| `export.ts` | PNG/SVG export |
| `focus.ts` | neighbourhood focus, edge visibility |
