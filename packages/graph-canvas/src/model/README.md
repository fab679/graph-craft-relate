# model/

`types.ts`: the public contract (`NodeInput`, `EdgeInput`, `Overlay`, callbacks…). `model.ts`: internal node/edge records + overlay resolution.

1.0 freeze (Slice 6): `Theme`, `RenderMode`, `Tool`, `SelectShape`,
`LayoutKind` (+ `LAYOUTS`), `NodeStyle`, `NodeInput`, `EdgeInput`,
`GroupInput`, `Overlay`, `EngineStats`, `NoteSummary`,
`EngineCallbacks`, and `GraphCanvasHandle` are stable — additive
changes only (new optional fields, new layout kinds); renames and
required fields need a major bump + codemod note.
