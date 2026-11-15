import type { Theme } from "../model/types";

/** Engine theming: type palettes, canvas theme tokens, node icons, colour helpers. */

const PALETTE: Record<Theme, string[]> = {
  light: ["#3b5bdb", "#e8590c", "#0ca678", "#c2255c", "#7048e8", "#1098ad", "#f08c00", "#5c7080", "#2f9e44", "#d6336c"],
  dark: ["#748ffc", "#ff922b", "#38d9a9", "#f783ac", "#b197fc", "#3bc9db", "#ffd43b", "#a3b1c2", "#69db7c", "#faa2c1"],
};
const EDGE_PALETTE: Record<Theme, string[]> = {
  // light values hold ≥4.5:1 on the canvas (edge labels are small text)
  light: ["#4a5fc0", "#a5521a", "#1e7a5e", "#c9366f", "#7d57d6", "#146f84", "#836800", "#556274"],
  dark: ["#8ea2f5", "#f2a15f", "#4fd1a5", "#f08cb0", "#b79cf5", "#4dc8d9", "#f2cb4a", "#9aa8bb"],
};
export const THEME = {
  light: { bg: "#f4f5f8", label: "#1b2330", halo: "rgba(246,247,249,0.92)", ring: "#ffffff", select: "#f59f00", dim: 0.14, muted: "#5d6a80", path: "#e11d48", panel: "#ffffff", border: "#dde2ea" },
  dark: { bg: "#0b0e14", label: "#e6ebf2", halo: "rgba(14,17,23,0.88)", ring: "#0e1117", select: "#fcc419", dim: 0.16, muted: "#8d9bb0", path: "#fb7185", panel: "#161b24", border: "#283142" },
} as const;

export type SlotKind = "node" | "edge";

/** Stable-incremental assignment: canvas types take the low slots first (each
 * batch sorted, so simultaneous newcomers are deterministic), schema-only
 * types follow; assigned slots never move and never free. Same reference
 * back when nothing is new, so callers can skip renders and writes. */
export function assignColorSlots(canvas: string[], schema: string[], prev: Record<string, number>): Record<string, number> {
  const fresh = (names: string[]) => [...new Set(names)].filter((t) => !(t in prev)).sort();
  const canvasFresh = fresh(canvas);
  const schemaFresh = fresh(schema);
  if (!canvasFresh.length && !schemaFresh.length) return prev;
  const next: Record<string, number> = { ...prev };
  const used = new Set(Object.values(prev));
  let free = 0;
  const take = () => { while (used.has(free)) free++; used.add(free); return free++; };
  for (const t of canvasFresh) next[t] = take();
  for (const t of schemaFresh) next[t] = take();
  return next;
}

export function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

function contrastOn(a: string, b: string): number {
  const [x, y] = [luminance(hex(a)), luminance(hex(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const GOLDEN = 137.508;

/** Slot to color: the curated band passes through; beyond it, golden-angle
 * hues (distinct at any count, no wraparound collisions). Edge slots fit
 * lightness to the 4.5:1 small-text floor against the canvas. */
export function slotColor(slot: number, theme: Theme, kind: SlotKind): string {
  const pal = kind === "node" ? PALETTE[theme] : EDGE_PALETTE[theme];
  if (slot >= 0 && slot < pal.length) return pal[slot];
  const hue = (((slot * GOLDEN) % 360) + 360) % 360;
  if (kind === "node") return theme === "dark" ? hslToHex(hue, 70, 65) : hslToHex(hue, 62, 45);
  const bg = THEME[theme].bg;
  const sat = theme === "dark" ? 70 : 65;
  let l = theme === "dark" ? 68 : 38;
  const step = theme === "dark" ? 2 : -2;
  for (let i = 0; i < 40; i++) {
    const c = hslToHex(hue, sat, l);
    if (contrastOn(c, bg) >= 4.5) return c;
    l += step;
    if (l < 8 || l > 94) break;
  }
  return hslToHex(hue, sat, Math.max(8, Math.min(94, l)));
}

/** Resolve a slot map to colors. Rotation preserves the curated band and
 * shifts the generated tail, so restyle stays harmonious at any offset. */
export function resolveAutoColors(
  slots: Record<string, number> | undefined, offset: number, theme: Theme, kind: SlotKind,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!slots) return out;
  const band = (kind === "node" ? PALETTE[theme] : EDGE_PALETTE[theme]).length;
  for (const [name, slot] of Object.entries(slots)) {
    const eff = slot < band ? (((slot + offset) % band) + band) % band : slot + offset;
    out[name] = slotColor(eff, theme, kind);
  }
  return out;
}

export function typeColors(nodes: { type: string }[], theme: Theme, offset = 0): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  const pal = PALETTE[theme];
  for (const n of nodes) if (!(n.type in out)) out[n.type] = pal[(((i++ + offset) % pal.length) + pal.length) % pal.length];
  return out;
}
/** relationship-type colours, same rules the engine uses (for legends) */
export function edgeTypeColors(edges: { label?: string }[], theme: Theme, styles: Record<string, { color?: string }> = {}, offset = 0): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  for (const e of edges) {
    const t = e.label ?? "";
    if (t in out) continue;
    const len = EDGE_PALETTE[theme].length;
    const auto = EDGE_PALETTE[theme][(((i++ + offset) % len) + len) % len];
    out[t] = validHex(styles[t]?.color ?? "") ?? auto;
  }
  return out;
}

export const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];
export const validHex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
const luminance = (rgb: [number, number, number]) => {
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
/** icon/badge foreground: whichever of ink or white contrasts more with the fill */
export function onColor(rgb: [number, number, number]) {
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const l = luminance(rgb);
  return ratio(l, luminance([0x1b / 255, 0x23 / 255, 0x30 / 255])) >= ratio(l, 1) ? "#1b2330" : "#ffffff";
}

/** 24x24 stroke icons. Add your own: name -> SVG path data. */
export const ICONS: Record<string, string> = {
  person: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  car: "M4 16v-4l2-5h12l2 5v4z M4 12h16 M7 16v2 M17 16v2",
  event: "M5 5h14v15H5z M5 10h14 M9 3v4 M15 3v4",
  building: "M6 21V4h12v17 M4 21h16 M10 8h1 M13 8h1 M10 12h1 M13 12h1 M10 16h4v5",
  pin: "M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  file: "M7 3h7l4 4v14H7z M14 3v4h4 M9.5 12h5 M9.5 16h5",
  camera: "M3 8h4l2-3h6l2 3h4v11H3z M15.5 13.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z",
  id: "M3 5h18v14H3z M7 10h4 M7 14h4 M17 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  alert: "M12 3l10 18H2z M12 10v5 M12 18v.5",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z",
  tag: "M3 8h18v8H3z M7 12h.5 M11 12h6",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  chat: "M4 5h16v11H9l-5 4z",
  plane: "M21 3L10 14 M21 3l-6.5 18L11 14 3 10.5z",
  ship: "M3 16h18l-2.5 5h-13z M12 16V5 M12 5c3 0 5 2 5 5h-5",
  train: "M5 4h14v11H5z M5 9h14 M8 19v1.5 M16 19v1.5",
  phone: "M7 2h10v20H7z M11 19h2",
  mail: "M3 5h18v14H3z M3 7l9 6 9-6",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M3 12h18 M12 3c3 2.5 3 15 0 18 M12 3c-3 2.5-3 15 0 18",
  home: "M4 11l8-7 8 7 M6 10v10h12V10 M10 20v-5h4v5",
  card: "M3 6h18v12H3z M3 10h18 M7 15h4",
  key: "M8 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z M11 11l9 9 M17 17l2-2",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 7v5l3.5 2",
  flag: "M6 21V4 M6 4h12l-3 4 3 4H6",
  box: "M3 8l9-5 9 5v8l-9 5-9-5z M3 8l9 5 9-5 M12 13v8",
  link: "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5 M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5",
  search: "M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M16.2 16.2L21 21",
  heart: "M12 21s-8-5-10-10a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c-2 5-10 10-10 10z",
  // networking / infrastructure
  server: "M4 4h16v6H4z M4 14h16v6H4z M7 7h.5 M7 17h.5 M16 7h1 M16 17h1",
  database: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  cloud: "M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.2 3.5 3.5 0 0 0 7 18z",
  network: "M12 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M6 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M22 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M10 7l-4 11 M14 7l4 11 M6 19h12",
  router: "M3 12h18v6H3z M7 15h.5 M17 15h.5 M12 12V8 M8 8h8 M9 5l3-3 3 3",
  wifi: "M3 9a15 15 0 0 1 18 0 M6 12a10 10 0 0 1 12 0 M9 15a5 5 0 0 1 6 0 M12 18v.5",
  signal: "M4 20V10 M9 20V6 M14 20V13 M19 20V4",
  antenna: "M12 13v8 M8 21h8 M6 9a8 8 0 0 1 12 0 M9 6l3 7 3-7 M12 3v3",
  satellite: "M5 19l4-4 M3 13l8-8 4 4-8 8z M14 4l6 6 M17 7l-4 4",
  satelliteDish: "M4 20l7-7 M5 12a8 8 0 0 1 8-8 M5 16a4 4 0 0 1 4-4 M15 5l4 4-6 2z",
  switch: "M3 8h18v8H3z M7 12h.5 M11 12h.5 M15 12h.5 M19 12h.5",
  firewall: "M4 4h16v16H4z M4 9h16 M4 14h16 M9 4v5 M14 9v5 M9 14v6 M14 14v6",
  hub: "M12 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M21 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M21 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M3 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M9 9l6-2 M9 9l6 7 M3 12h3",
  topology: "M12 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M6 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M22 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M10 6l-4 12 M14 6l4 12 M6 19h12",
  cpu: "M8 8h8v8H8z M4 8h4 M4 12h4 M4 16h4 M16 8h4 M16 12h4 M16 16h4 M8 4v4 M12 4v4 M16 4v4 M8 16v4 M12 16v4 M16 16v4",
  chip: "M6 6h12v12H6z M9 9h6v6H9z M3 9h3 M3 15h3 M18 9h3 M18 15h3 M9 3v3 M15 3v3 M9 18v3 M15 18v3",
  terminal: "M4 5h16v14H4z M7 9l3 3-3 3 M12 15h5",
  code: "M9 7l-5 5 5 5 M15 7l5 5-5 5",
  bug: "M9 6a3 3 0 0 1 6 0 M7 9h10v5a5 5 0 0 1-10 0z M4 11h3 M17 11h3 M4 16h3 M17 16h3 M9 6l-2-2 M15 6l2-2 M12 14v4",
  gitBranch: "M6 4v16 M6 8h6a4 4 0 0 1 4 4v8 M18 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M18 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  gitMerge: "M6 4v16 M6 8h5a5 5 0 0 1 5 5v7 M18 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M18 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  container: "M4 7h16v10H4z M8 7V4h8v3 M8 17v3h8v-3 M4 12h16",
  share: "M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M22 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M22 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M6 12l10-5 M6 12l10 5",
  // security
  shieldCheck: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M8.5 12l2.5 2.5 4.5-5",
  lock: "M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v10H5z M12 15v2",
  fingerprint: "M12 4a8 8 0 0 1 8 8 M4 12a8 8 0 0 1 8-8 M7 12a5 5 0 0 1 10 0 M9.5 12a2.5 2.5 0 0 1 5 0 M12 14v3 M7 15c0 2 1 3 2 4 M17 15c0 2-1 3-2 4",
  radar: "M12 12a9 9 0 1 1-9 9 M12 12a5 5 0 1 0 5 5 M12 12l7-7 M12 3v2 M21 12h-2",
  activity: "M3 12h4l2-5 4 10 2-5h6",
  // tech / tools
  settings: "M12 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M12 3v2 M12 19v2 M3 12h2 M19 12h2 M5.6 5.6l1.4 1.4 M17 17l1.4 1.4 M18.4 5.6L17 7 M7 17l-1.4 1.4",
  wrench: "M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5z M14 10l2-2",
  hammer: "M14 4l6 6-3 3-6-6z M11 7l-7 7 3 3 7-7",
  zap: "M13 2L4 14h6l-1 8 9-12h-6z",
  battery: "M3 8h16v8H3z M21 11v2 M6 11v2 M9 11v2 M12 11v2",
  plug: "M9 3v5 M15 3v5 M7 8h10v4a5 5 0 0 1-10 0z M12 17v4",
  power: "M12 3v9 M6.5 6.5a8 8 0 1 0 11 0",
  lightbulb: "M9 18h6 M10 21h4 M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4z",
  // people
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75",
  userPlus: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M19 8v6 M22 11h-6",
  // places / business
  factory: "M3 21V9l6 3V9l6 3V9l6 3v9z M7 21v-4h2v4 M12 21v-4h2v4 M17 21v-4h2v4",
  hospital: "M4 4h16v16H4z M12 8v8 M8 12h8",
  school: "M3 10l9-6 9 6 M5 10v10 M19 10v10 M3 20h18 M9 14h6v6H9z",
  store: "M4 9l2-5h12l2 5 M4 9h16v11H4z M9 20v-6h6v6",
  bank: "M3 10l9-6 9 6 M5 10v10 M9 10v10 M15 10v10 M19 10v10 M3 20h18",
  museum: "M3 9l9-6 9 6 M5 9v11 M19 9v11 M3 20h18 M8 12v5 M12 12v5 M16 12v5",
  tree: "M12 21v-5 M7 16l5-12 5 12z M8 12h8",
  mountain: "M3 20l6-12 4 7 2-4 6 9z",
  water: "M3 14c3-3 6-3 9 0s6 3 9 0 M3 18c3-3 6-3 9 0s6 3 9 0",
  fire: "M12 21c4 0 7-3 7-7 0-4-3-6-4-10-1 4-3 5-4 7-1-2-2-3-2-5-2 3-4 5-4 8 0 4 3 7 7 7z",
  // travel
  truck: "M3 7h11v9H3z M14 10h4l3 3v3h-7z M7 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M19 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  bike: "M5 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M7 16l4-6 4 6 M11 10l-2-3h3 M11 10h5",
  rocket: "M5 19c-1-4 1-8 5-11l5-4 2 6-4 5c-3 4-7 5-8 4z M9 15l-4 4 M14 6l4 4",
  compass: "M12 3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M16 8l-2 6-6 2 2-6z",
  route: "M6 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M22 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M5 6v4a4 4 0 0 0 4 4h6a4 4 0 0 1 4 4",
  // media
  video: "M3 6h12v12H3z M15 10l6-3v10l-6-3",
  mic: "M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3z M5 11a7 7 0 0 0 14 0 M12 18v3 M8 21h8",
  music: "M9 18V5l10-2v13 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  image: "M3 5h18v14H3z M8 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M3 17l5-5 4 4 3-3 6 6",
  film: "M3 5h18v14H3z M7 5v14 M17 5v14 M3 9h4 M3 15h4 M17 9h4 M17 15h4",
  bell: "M18 16H6l1-2V9a5 5 0 0 1 10 0v5z M10 20h4",
  // money / commerce
  dollar: "M12 3v18 M8 7h6a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h7",
  creditCard: "M3 6h18v12H3z M3 10h18 M7 15h4",
  wallet: "M4 6h14a2 2 0 0 1 2 2v10H4z M4 6l12-3 2 3 M16 12h4v4h-4z",
  cart: "M3 4h2l3 10h10l3-7H7 M9 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M18 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z",
  bag: "M5 8h14l-1 12H6z M9 8V6a3 3 0 0 1 6 0v2",
  book: "M4 5h7a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H4z M20 5h-7a3 3 0 0 0-3 3v12a3 3 0 0 1 3-3h7z",
  graduation: "M2 9l10-5 10 5-10 5z M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5",
  // navigation / symbols
  compassNeedle: "M12 3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M16 8l-2 6-6 2 2-6z",
  target: "M12 3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0z M12 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0z",
  crosshair: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  location: "M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  check: "M4 12l5 5L20 6",
  close: "M6 6l12 12 M18 6L6 18",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  arrowRight: "M4 12h16 M14 6l6 6-6 6",
  arrowLeft: "M20 12H4 M10 6l-6 6 6 6",
  arrowUp: "M12 20V4 M6 10l6-6 6 6",
  arrowDown: "M12 4v16 M6 14l6 6 6-6",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 11v5 M12 7.5v.5",
  folder: "M3 6h7l2 2h9v11H3z",
  package: "M3 8l9-5 9 5v8l-9 5-9-5z M3 8l9 5 9-5 M12 13v8 M7.5 5.5l9 5",
  document: "M7 3h7l4 4v14H7z M14 3v4h4 M9.5 12h5 M9.5 16h5",
  palette: "M12 3a9 9 0 0 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4 6 6 0 0 0-9-6z M7 9v.5 M9.5 6.5v.5 M14.5 6.5v.5 M17 9v.5",
  shapes: "M13 14a5 5 0 1 1-10 0 5 5 0 0 1 10 0z M14.5 11.5h6v6h-6z M17.5 2.5l4 7h-8z",
  brush: "M4 20c2-1 3-3 3-5l3 3c-2 0-4 1-5 3z M8 13l7-7 3 3-7 7z M15 6l3 3",
  layers2: "M12 3l9 5-9 5-9-5z M3 12.5l9 5 9-5 M3 16.5l9 5 9-5",
};

/** Grouped catalogue for the icon picker; names must exist in ICONS. */
export const ICON_GROUPS: Record<string, string[]> = {
  Networking: ["server", "database", "cloud", "network", "router", "wifi", "signal", "antenna", "satellite", "satelliteDish", "switch", "firewall", "hub", "topology", "cpu", "chip"],
  Tech: ["terminal", "code", "bug", "gitBranch", "gitMerge", "container", "link", "share", "settings", "wrench", "hammer", "zap", "battery", "plug", "power", "lightbulb", "radar", "activity"],
  Security: ["shield", "shieldCheck", "lock", "key", "fingerprint", "eye", "eyeOff", "alert"],
  People: ["person", "users", "userPlus", "id", "chat", "mail", "phone", "heart"],
  Places: ["building", "home", "factory", "hospital", "school", "store", "bank", "museum", "tree", "mountain", "water", "fire", "globe"],
  Travel: ["car", "truck", "bike", "plane", "ship", "train", "rocket", "map", "compass", "route", "location"],
  Business: ["dollar", "creditCard", "wallet", "cart", "bag", "book", "graduation", "card", "tag", "flag"],
  Media: ["camera", "video", "mic", "music", "image", "film", "bell", "event", "clock"],
  Objects: ["box", "package", "folder", "file", "document", "pin", "star"],
  Navigation: ["search", "target", "crosshair", "arrowRight", "arrowLeft", "arrowUp", "arrowDown", "check", "close", "plus", "minus", "info", "palette", "brush", "shapes", "layers2"],
};
