/** Global keyboard shortcuts (every dock button has one). */
import { useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Panel } from "../app/constants";
import type { Tool } from "@graph-craft/canvas";
import type { Ctx } from "../app/constants";
import type { Inspection } from "../store";

const PANEL_KEYS: Record<string, Exclude<Panel, null>> = { 1: "layout", 2: "focus", 3: "analyze", 4: "time", 5: "groups", 6: "scenes", 7: "settings", 8: "help", 9: "schema" };

export function useShortcuts(p: {
  setCtx: Dispatch<SetStateAction<Ctx | null>>;
  setInsp: Dispatch<SetStateAction<Inspection | null>>;
  setTool: Dispatch<SetStateAction<Tool>>;
  setPanel: Dispatch<SetStateAction<Panel>>;
  openSearch: () => void;
  fit: () => void;
  zoom: (f: number) => void;
  actRef: RefObject<(a: string) => void>;
  syncRef: RefObject<() => void>;
  cycleTheme: () => void;
  cycleAccent: () => void;
}) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = /INPUT|TEXTAREA|SELECT/.test(el.tagName), k = e.key.toLowerCase();
      const mac = /Mac|iPhone|iPad/.test(navigator.platform);
      // Super/Win belongs to the window manager (Omarchy binds Super+…);
      // never swallow it. On macOS Meta is Cmd, so it is the app modifier.
      if (!mac && e.metaKey) return;
      const cmd = mac ? e.metaKey : e.ctrlKey;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      if (plain && e.key === "Escape") { p.setCtx(null); p.setInsp(null); p.setTool("pointer"); p.setPanel(null); return; }
      if (plain && !typing && e.key === "/") { e.preventDefault(); p.openSearch(); return; }
      if (plain && !typing && PANEL_KEYS[e.key]) { const id = PANEL_KEYS[e.key]; p.setPanel((x) => (x === id ? null : id)); return; }
      if (plain && !typing && k === "l") { p.setPanel((x) => (x === "layers" ? null : "layers")); return; }
      if (plain && !typing && (k === "v" || k === "s" || k === "c" || k === "n")) { p.setTool(k === "v" ? "pointer" : k === "s" ? "select" : k === "c" ? "connect" : "add"); return; }
      if (plain && !typing && e.key === "0") { p.fit(); return; }
      if (plain && !typing && k === "f") { p.actRef.current?.("Fit to selection"); return; }
      if (plain && !typing && (e.key === "+" || e.key === "=")) { p.zoom(1.4); return; }
      if (plain && !typing && (e.key === "-" || e.key === "_")) { p.zoom(1 / 1.4); return; }
      if (plain && !typing && k === "t") { (e.shiftKey ? p.cycleAccent : p.cycleTheme)(); return; }
      if (cmd && k === "s" && !e.shiftKey) { e.preventDefault(); p.syncRef.current?.(); return; }
      if (!cmd || (typing && k !== "enter")) return;
      const map: [boolean, string][] = [
        [k === "i", "Inspect"], [k === "e", "Expand selection"], [k === "r" && e.shiftKey, "Select related nodes"], [k === "a" && e.altKey, "Invert selection"],
        [k === "a" && !e.altKey, "Select all"], [k === "f", "Fit to selection"], [k === "h" && !e.shiftKey, "Dismiss"], [k === "h" && e.shiftKey, "Dismiss others"],
        [k === "s" && e.shiftKey, "Dismiss single nodes"], [e.key === "Backspace", "Clear Scene"], [k === "z" && !e.shiftKey, "Undo"], [k === "y" || (k === "z" && e.shiftKey), "Redo"],
      ];
      const hit = map.find((x) => x[0]); if (hit) { e.preventDefault(); p.actRef.current?.(hit[1]); }
    };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
