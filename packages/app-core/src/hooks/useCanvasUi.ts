/** Canvas chrome state: tool, layout, visibility, per-category styling. */
import { useEffect, useState } from "react";
import type { LayoutKind, SelectShape, Tool } from "@graph-craft/canvas";
import type { CategoryStyle } from "../panels/Pickers";
import type { Storage } from "../store";

export function useCanvasUi(storage: Storage) {
  const [tool, setTool] = useState<Tool>("pointer");
  const [shape, setShape] = useState<SelectShape>("box");
  const [layout, setLayout] = useState<LayoutKind>("force");
  const [basemap, setBasemap] = useState(true);
  const [hops, setHops] = useState(1);
  const [hideOthers, setHideOthers] = useState(false);
  const [hiddenTypes, setHiddenTypes] = useState<string[]>([]);
  const [hiddenRel, setHiddenRel] = useState<string[]>([]);
  const [style, setStyle] = useState<Record<string, CategoryStyle>>(() => storage.load("style", {}));
  const [relStyle, setRelStyle] = useState<Record<string, { color?: string }>>(() => storage.load("relstyle", {}));
  const [paletteOffset, setPaletteOffset] = useState<number>(() => storage.load("paletteOffset", 0));
  const [colorSlots, setColorSlots] = useState<{ n: Record<string, number>; e: Record<string, number> }>(
    () => storage.load("colorSlots", { n: {}, e: {} }),
  );

  useEffect(() => storage.save("style", style), [style, storage]);
  useEffect(() => storage.save("relstyle", relStyle), [relStyle, storage]);
  useEffect(() => storage.save("paletteOffset", paletteOffset), [paletteOffset, storage]);
  useEffect(() => storage.save("colorSlots", colorSlots), [colorSlots, storage]);

  return {
    tool, setTool, shape, setShape, layout, setLayout, basemap, setBasemap,
    hops, setHops, hideOthers, setHideOthers, hiddenTypes, setHiddenTypes,
    hiddenRel, setHiddenRel, style, setStyle, relStyle, setRelStyle,
    paletteOffset, setPaletteOffset, colorSlots, setColorSlots,
  };
}

export type CanvasUiApi = ReturnType<typeof useCanvasUi>;
