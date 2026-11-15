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

function hexInk(hex: string): string {
  const h = hex.replace("#", "").trim();
  if (!/^[0-9a-f]{3,8}$/i.test(h)) return "#ffffff";
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.58 ? "#0b0e14" : "#ffffff";
}

/** Apply Omarchy colors as inline tokens; the CSS omarchy-accent rules map
 *  the canvas's scoped tokens onto the same values. */
export function applyOmarchyVars(data: OmarchyThemeData): void {
  if (typeof document === "undefined") return;
  const c = data.colors;
  const pick = (...keys: string[]) => keys.map((k) => c[k]).find((v) => !!v) ?? "";
  const bg = pick("background", "dark_background") || (data.mode === "dark" ? "#0b0e14" : "#f4f5f8");
  const panel = pick("lighter_background", "background", "dark_background") || bg;
  const fg = pick("foreground", "bright_foreground") || (data.mode === "dark" ? "#e8ecf4" : "#1b2330");
  const mut = pick("muted", "dark_foreground", "light_foreground") || fg;
  const line = pick("selection", "dark_foreground") || mut;
  const acc = pick("accent", "cyan", "blue") || "#4c8bf5";
  const root = document.documentElement;
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  set("--omarchy-bg", bg);
  set("--omarchy-panel", panel);
  set("--omarchy-line", line);
  set("--omarchy-fg", fg);
  set("--omarchy-mut", mut);
  set("--omarchy-acc", acc);
  set("--omarchy-acc-ink", hexInk(acc));
  set("--bg", bg);
  set("--panel", panel);
  set("--line", line);
  set("--fg", fg);
  set("--mut", mut);
  set("--acc", acc);
  set("--acc-ink", hexInk(acc));
}

export function clearOmarchyVars(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const k of VAR_KEYS) root.style.removeProperty(k);
}
