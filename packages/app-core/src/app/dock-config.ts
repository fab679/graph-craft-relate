/** Bottom dock configuration: tool/panel groups, badges, footer status. */
import { PANEL_TITLES, THEME_ICONS, type Panel } from "./constants";
import type { DockItem } from "../dock/Dock";
import { redactPaths } from "../lib/redact";
import type { EngineStats, LayoutKind, Tool } from "@graph-craft/canvas";

export function toolHintFor(tool: Tool): string {
  return tool === "select" ? "Drag to select. Hold Shift to add."
    : tool === "connect" ? "Name it here, then drag from one node to another."
    : tool === "add" ? "Click empty canvas to place a node." : "";
}

export function buildDockGroups(p: {
  tool: Tool;
  setTool: (t: Tool) => void;
  panel: Panel;
  setPanel: (x: Panel) => void;
  layout: LayoutKind;
  overlay: unknown;
  timeOn: boolean;
  groupCount: number;
  themeChoice: "system" | "light" | "dark";
  nextTheme: string;
  cycleTheme: () => void;
  omarchyAvailable: boolean;
  followOmarchy: boolean;
  setFollowOmarchy: (on: boolean) => void;
  accent: string;
  nextAccent: string;
  cycleAccent: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  fit: () => void;
  zoom: (f: number) => void;
  act: (a: string) => void;
  restyle: () => void;
}): DockItem[][] {
  const toolItem = (id: Tool, text: string, icon: DockItem["icon"], key: string): DockItem =>
    ({ id, label: text, icon, hint: key, active: p.tool === id, onClick: () => p.setTool(id) });
  const panelItem = (id: Exclude<Panel, null>, icon: DockItem["icon"], hint: string, badge?: DockItem["badge"]): DockItem => ({
    id, label: PANEL_TITLES[id], icon, hint, badge, active: p.panel === id, onClick: () => p.setPanel(p.panel === id ? null : id),
  });
  return [
    [toolItem("pointer", "Pointer", "pointer", "V"), toolItem("select", "Select nodes", "select", "S"), toolItem("connect", "Draw a relationship", "connect", "C"), toolItem("add", "Add a node", "add", "N")],
    [
      { id: "undo", label: "Undo", icon: "undo", hint: "⌘Z", disabled: !p.canUndo, onClick: p.undo },
      { id: "redo", label: "Redo", icon: "redo", hint: "⇧⌘Z", disabled: !p.canRedo, onClick: p.redo },
      { id: "fit", label: "Fit to screen", icon: "fit", hint: "0", onClick: p.fit },
      { id: "zin", label: "Zoom in", icon: "plus", hint: "+", onClick: () => p.zoom(1.4) },
      { id: "zout", label: "Zoom out", icon: "minus", hint: "−", onClick: () => p.zoom(1 / 1.4) },

      { id: "clear", label: "Clear scene", icon: "eraser", hint: "⌘⌫", onClick: () => p.act("Clear Scene") },
    ],
    [
      panelItem("layout", p.layout === "geo" ? "map" : "layout", "1"),
      panelItem("focus", "focus", "2"),
      panelItem("analyze", "analyze", "3", p.overlay ? "•" : undefined),
      panelItem("time", "time", "4", p.timeOn ? "•" : undefined),
      panelItem("groups", "groups", "5", p.groupCount || undefined),
      panelItem("scenes", "file", "6"),
      panelItem("settings", "sliders", "7"),
      panelItem("help", "info", "8"),
      panelItem("schema", "db", "9"),
      panelItem("agents", "send", ""),
      panelItem("layers", "layers", "L"),
    ],
    [
      { id: "theme", label: `Theme: ${p.themeChoice} (switch to ${p.nextTheme})`, icon: THEME_ICONS[p.themeChoice], hint: "T", onClick: p.cycleTheme },
      ...(p.omarchyAvailable ? [{
        id: "omarchy",
        label: p.followOmarchy ? "Using the Omarchy theme (click to stop)" : "Use the Omarchy theme",
        icon: "omarchy" as const,
        hint: "O",
        active: p.followOmarchy,
        onClick: () => p.setFollowOmarchy(!p.followOmarchy),
      }] : []),
      { id: "accent", label: `Accent: ${p.accent} (switch to ${p.nextAccent})`, icon: "swatch", hint: "⇧T", onClick: p.cycleAccent },
      { id: "restyle", label: "Restyle all (resets custom colors)", icon: "palette", hint: "", onClick: p.restyle },
    ],
  ];
}

export interface DockGroupMeta { label: string; icon: DockItem["icon"] }

/** Compact dock (MD/tablet): one button per group; Tools/Theme mirror live state. */
export function compactGroupMeta(p: { tool: Tool; themeChoice: "system" | "light" | "dark"; omarchyAvailable?: boolean; followOmarchy?: boolean }): DockGroupMeta[] {
  return [
    { label: "Tools", icon: p.tool },
    { label: "View", icon: "fit" },
    { label: "Panels", icon: "layers" },
    { label: p.omarchyAvailable && p.followOmarchy ? "Omarchy" : "Theme", icon: p.omarchyAvailable && p.followOmarchy ? "omarchy" : THEME_ICONS[p.themeChoice] },
  ];
}

export function footerStatus(p: {
  msg: string; nodes: number; edges: number; stats: EngineStats | null; selSize: number;
}): string {
  const s = p.stats;
  const msg = redactPaths(p.msg);
  return `${msg} · ${p.nodes.toLocaleString()} nodes · ${p.edges.toLocaleString()} links${s ? ` · ${s.mode}${s.fps > 0 ? ` · ${s.fps} fps` : ""}${s.gl === false ? " · no WebGL" : ""}` : ""}${p.selSize ? ` · ${p.selSize} selected` : ""}`;
}
