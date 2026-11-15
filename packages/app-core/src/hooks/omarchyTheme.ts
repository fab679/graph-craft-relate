/**
 * Optional Omarchy integration. Omarchy is an Arch/Hyprland desktop with a
 * current theme and accent; when the app runs there, it can mirror those
 * colors instead of its own theme/accent choices. Detection is done by the
 * desktop shell; browsers and other Linux desktops see no option.
 */
export type OmarchyThemeData = {
  name: string;
  mode: "dark" | "light";
  colors: Record<string, string>;
};

export interface OmarchyApi {
  load(): Promise<OmarchyThemeData | null>;
  /** Subscribe to Omarchy theme-change events (desktop shell). */
  subscribe?(fn: () => void): Promise<() => void> | (() => void);
}

export type OmarchySnapshot = {
  available: boolean;
  data: OmarchyThemeData | null;
  loading: boolean;
};

let snapshot: OmarchySnapshot = { available: false, data: null, loading: false };
let started = false;
const listeners = new Set<() => void>();

export function getOmarchySnapshot(): OmarchySnapshot {
  return snapshot;
}

export function subscribeOmarchy(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  snapshot = { ...snapshot };
  for (const fn of listeners) fn();
}

let refreshing = false;
let listening = false;
let listenTimer: number | undefined;

/** Event-driven refresh: the shell watches Omarchy state files. */
export function listenOmarchy(api?: OmarchyApi): void {
  if (!api?.subscribe || listening || typeof window === "undefined") return;
  listening = true;
  Promise.resolve(api.subscribe(() => {
    if (listenTimer) window.clearTimeout(listenTimer);
    // Theme-set writes several files; coalesce them into one re-read.
    listenTimer = window.setTimeout(() => void refreshOmarchy(api), 180);
  })).catch(() => {
    listening = false;
  });
}

/** Reload the current Omarchy theme (also used by the follow-mode poller). */
export async function refreshOmarchy(api?: OmarchyApi): Promise<void> {
  if (!api || refreshing) return;
  refreshing = true;
  try {
    const data = await api.load();
    snapshot = { available: !!data, data, loading: false };
  } catch {
    snapshot = { available: false, data: null, loading: false };
  } finally {
    refreshing = false;
  }
  emit();
}

/** Load once per session; safe to call from every useTheme instance. */
export async function initOmarchy(api?: OmarchyApi): Promise<void> {
  if (!api || started) return;
  started = true;
  snapshot = { available: false, data: null, loading: true };
  emit();
  await refreshOmarchy(api);
}

const VAR_KEYS = [
  "--omarchy-bg", "--omarchy-panel", "--omarchy-line", "--omarchy-fg",
  "--omarchy-mut", "--omarchy-acc", "--omarchy-acc-ink",
  "--bg", "--panel", "--line", "--fg", "--mut", "--acc", "--acc-ink",
] as const;

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const h = hex.replace("#", "").trim();
  if (!/^[0-9a-f]{3,8}$/i.test(h)) return null;
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function toHex([r, g, b]: Rgb): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/** Omarchy palettes can name a `muted`/`accent` that is nearly invisible on
 *  their own background (e.g. The Matrix's #2A2A2A muted on #000). Raise
 *  text contrast toward `toward` (usually foreground), then white/black. */
function readable(color: string, bg: string, min: number, toward?: string): string {
  const c = parseHex(color);
  const b = parseHex(bg);
  if (!c || !b || contrast(c, b) >= min) return color;
  const targets: Rgb[] = [];
  const t = toward ? parseHex(toward) : null;
  if (t) targets.push(t);
  targets.push([255, 255, 255], [0, 0, 0]);
  let best = c;
  let bestRatio = contrast(c, b);
  for (const target of targets) {
    for (let step = 1; step <= 20; step++) {
      const candidate = mix(c, target, step / 20);
      const ratio = contrast(candidate, b);
      if (ratio > bestRatio) {
        best = candidate;
        bestRatio = ratio;
      }
      if (ratio >= min) return toHex(candidate);
    }
  }
  return toHex(best);
}

/** Panels must separate from the page background even in near-black themes. */
function surface(color: string, bg: string, toward: string): string {
  const c = parseHex(color);
  const b = parseHex(bg);
  const t = parseHex(toward);
  if (!c || !b || !t || contrast(c, b) >= 1.16) return color;
  return toHex(mix(c, t, 0.07));
}

function inkOn(hex: string): string {
  const c = parseHex(hex);
  if (!c) return "#ffffff";
  const dark: Rgb = [11, 14, 20];
  const light: Rgb = [255, 255, 255];
  return contrast(c, dark) >= contrast(c, light) ? "#0b0e14" : "#ffffff";
}

/** Apply Omarchy colors as inline tokens; the CSS omarchy-accent rules map
 *  the canvas's scoped tokens onto the same values. */
export function applyOmarchyVars(data: OmarchyThemeData): void {
  if (typeof document === "undefined") return;
  const c = data.colors;
  const pick = (...keys: string[]) => keys.map((k) => c[k]).find((v) => !!v) ?? "";
  const bg = pick("background", "dark_background") || (data.mode === "dark" ? "#0b0e14" : "#f4f5f8");
  const rawPanel = pick("lighter_background", "background", "dark_background") || bg;
  const rawFg = pick("foreground", "bright_foreground") || (data.mode === "dark" ? "#e8ecf4" : "#1b2330");
  const rawMut = pick("muted", "dark_foreground", "light_foreground") || rawFg;
  const rawLine = pick("selection", "dark_foreground") || rawMut;
  const rawAcc = pick("accent", "cyan", "blue") || "#4c8bf5";
  // Keep Omarchy's palette but repair unreadable pairs. The Matrix, for
  // example, ships a #2A2A2A muted on #000000: valid for a terminal's dim
  // border, invisible for app copy. Text is lifted toward foreground.
  const fg = readable(rawFg, bg, 7);
  const panel = surface(rawPanel, bg, fg);
  const mut = readable(rawMut, bg, 7, fg);
  const line = readable(rawLine, bg, 3, fg);
  const acc = readable(rawAcc, bg, 4.5, fg);
  const accInk = inkOn(acc);
  const root = document.documentElement;
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  set("--omarchy-bg", bg);
  set("--omarchy-panel", panel);
  set("--omarchy-line", line);
  set("--omarchy-fg", fg);
  set("--omarchy-mut", mut);
  set("--omarchy-acc", acc);
  set("--omarchy-acc-ink", accInk);
  set("--bg", bg);
  set("--panel", panel);
  set("--line", line);
  set("--fg", fg);
  set("--mut", mut);
  set("--acc", acc);
  set("--acc-ink", accInk);
}

export function clearOmarchyVars(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const k of VAR_KEYS) root.style.removeProperty(k);
}
