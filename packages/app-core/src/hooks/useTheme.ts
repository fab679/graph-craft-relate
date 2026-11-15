/** Theme / accent / dock-panel state with persistence (optional Omarchy follow). */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Theme } from "@graph-craft/canvas";
import { ACCENT_ORDER, PANEL_TITLES, THEME_ORDER, type Accent, type Panel, type ThemeChoice } from "../app/constants";
import type { Storage } from "../store";
import {
  applyOmarchyVars, clearOmarchyVars, getOmarchySnapshot, initOmarchy,
  listenOmarchy, refreshOmarchy, subscribeOmarchy, type OmarchyApi,
} from "./omarchyTheme";

export type AccentChoice = Accent | "omarchy";

const THEME_EVENT = "graphcraft-theme-changed";
const notifyTheme = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(THEME_EVENT));
};

export function useTheme(storage: Storage, omarchy?: OmarchyApi) {
  const om = useSyncExternalStore(subscribeOmarchy, getOmarchySnapshot, getOmarchySnapshot);
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>("system");
  const [systemDark, setSystemDark] = useState(false);
  const [accent, setAccent] = useState<Accent>("indigo");
  const [followOmarchy, setFollow] = useState<boolean>(() => {
    const explicit = storage.loadRaw("omarchy-follow");
    // Omarchy users follow their desktop by default; the Settings toggle opts out.
    return explicit != null ? explicit !== "0" : true;
  });
  const [panel, setPanel] = useState<Panel>(null);

  useEffect(() => {
    if (omarchy) {
      listenOmarchy(omarchy);
      void initOmarchy(omarchy);
    }
  }, [omarchy]);
  useEffect(() => {
    if (!omarchy || !followOmarchy) return;
    const timer = window.setInterval(() => void refreshOmarchy(omarchy), 30_000);
    return () => window.clearInterval(timer);
  }, [omarchy, followOmarchy]);

  useEffect(() => {
    const t = storage.loadRaw("theme");
    if (t === "light" || t === "dark" || t === "system") setThemeChoice(t);
    const a = storage.loadRaw("accent");
    if (a === "indigo" || a === "forest" || a === "sunset") setAccent(a);
    const p = storage.loadRaw("panel");
    if (p && p in PANEL_TITLES) setPanel(p as Panel);
  }, [storage]);
  useEffect(() => {
    const reload = () => {
      const explicit = storage.loadRaw("omarchy-follow");
      setFollow(explicit != null ? explicit !== "0" : true);
      const t = storage.loadRaw("theme");
      if (t === "light" || t === "dark" || t === "system") setThemeChoice(t);
      const a = storage.loadRaw("accent");
      if (a === "indigo" || a === "forest" || a === "sunset") setAccent(a);
    };
    window.addEventListener(THEME_EVENT, reload);
    return () => window.removeEventListener(THEME_EVENT, reload);
  }, [storage]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => setSystemDark(mq.matches);
    follow();
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, []);

  const systemTheme: Theme = systemDark ? "dark" : "light";
  const manualTheme: Theme = themeChoice === "system" ? systemTheme : themeChoice;
  // Follow mode exists only on Omarchy. Keeping the stored preference is fine,
  // but it must not label the theme control "Omarchy" on other desktops.
  const followActive = followOmarchy && om.available;
  const following = !!(followActive && om.data);
  const theme: Theme = following ? om.data!.mode : manualTheme;
  const accentChoice: AccentChoice = following ? "omarchy" : accent;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.accent = accentChoice;
    if (following) applyOmarchyVars(om.data!);
    else clearOmarchyVars();
  }, [theme, accentChoice, following, om.data]);

  const setFollowOmarchy = useCallback((on: boolean) => {
    storage.saveRaw("omarchy-follow", on ? "1" : "0");
    setFollow(on);
    notifyTheme();
  }, [storage]);

  const cycleTheme = useCallback(() => {
    if (followActive) setFollowOmarchy(false);
    setThemeChoice((c) => {
      const next = THEME_ORDER[(THEME_ORDER.indexOf(c) + 1) % THEME_ORDER.length] ?? "system";
      storage.saveRaw("theme", next);
      notifyTheme();
      return next;
    });
  }, [followActive, setFollowOmarchy, storage]);
  const cycleAccent = useCallback(() => {
    if (followActive) setFollowOmarchy(false);
    setAccent((a) => {
      const next = ACCENT_ORDER[(ACCENT_ORDER.indexOf(a) + 1) % ACCENT_ORDER.length] ?? "indigo";
      storage.saveRaw("accent", next);
      notifyTheme();
      return next;
    });
  }, [followActive, setFollowOmarchy, storage]);
  const nextTheme = THEME_ORDER[(THEME_ORDER.indexOf(themeChoice) + 1) % THEME_ORDER.length] ?? "system";
  const nextAccent = ACCENT_ORDER[(ACCENT_ORDER.indexOf(accent) + 1) % ACCENT_ORDER.length] ?? "indigo";
  const pickAccent = useCallback((a: Accent) => {
    if (followActive) setFollowOmarchy(false);
    storage.saveRaw("accent", a);
    setAccent(a);
    notifyTheme();
  }, [followActive, setFollowOmarchy, storage]);
  const setTheme = useCallback((t: ThemeChoice) => {
    if (followActive) setFollowOmarchy(false);
    storage.saveRaw("theme", t);
    setThemeChoice(t);
    notifyTheme();
  }, [followActive, setFollowOmarchy, storage]);

  return {
    themeChoice, theme, accent: accentChoice, accentChoice, panel, setPanel,
    cycleTheme, cycleAccent, nextTheme, nextAccent, pickAccent, setTheme,
    followOmarchy: followActive, following, setFollowOmarchy,
    omarchyAvailable: om.available, omarchyName: om.data?.name ?? "",
  };
}

export type ThemeApi = ReturnType<typeof useTheme>;
