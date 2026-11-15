/**
 * Desktop file intake: deep-link arrivals (double-clicked files at start
 * and at runtime) plus single-instance argv from second launches, all
 * routed to one path handler. Browsers no-op.
 */
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { CLOSE_REQUESTED_EVENT, OPEN_FILE_EVENT, QUIT_APPROVED_EVENT } from "@graph-craft/core";
import { isDesktop, parseFileTarget } from "./store/drivers/sidecar-cmd";

export { CLOSE_REQUESTED_EVENT, OPEN_FILE_EVENT, QUIT_APPROVED_EVENT };

/** Publish the session's agent token to the canvas bridge (desktop only). */
export async function publishAgentToken(token: string): Promise<void> {
  if (!isDesktop()) return;
  await invoke("mcp_set_agent_token", { token });
}

/** Logout: disable the canvas bridge and remove its discovery file. */
export async function lockAgentAccess(): Promise<void> {
  if (!isDesktop()) return;
  await invoke("mcp_lock");
}

function toPath(u: string): string | null {
  if (/^file:\/\//i.test(u)) return parseFileTarget(u);
  // Ignore custom URL schemes; keep plain paths (single-instance argv).
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[A-Za-z]:[\\/]/.test(u)) return null;
  return u || null;
}

/** File the app was launched with, if any (checked once at boot). */
export async function getStartupPath(): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    const urls = (await getCurrent()) ?? [];
    for (const u of urls) {
      const p = u ? toPath(u) : null;
      if (p) return p;
    }
  } catch {
    /* no intake */
  }
  return null;
}

/** Runtime arrivals: deep links while running + second-launch argv. */
export async function initRuntimeIntake(openPath: (path: string) => void): Promise<void> {
  if (!isDesktop()) return;
  try {
    await onOpenUrl((urls) => urls.forEach((u) => {
      const p = toPath(u);
      if (p) openPath(p);
    }));
  } catch {
    /* ignore */
  }
  try {
    await listen<string[]>("single-instance-args", (e) => e.payload.slice(1).forEach(openPath));
  } catch {
    /* ignore */
  }
}

export async function readOpenFile(path: string): Promise<string> {
  return readTextFile(path);
}

/**
 * Desktop close guard: ask the canvas for a verdict (sync/discard/cancel)
 * instead of quitting with unsynced drafts. Browsers no-op (beforeunload
 * covers them from the Explorer side). Resolves quitting through a second
 * event so an async sync can finish before the window closes.
 */
export async function initCloseGuard(): Promise<void> {
  if (!isDesktop()) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    let quitting = false;
    await win.onCloseRequested(async (e) => {
      if (quitting) return;
      e.preventDefault();
      const detail: { handled: boolean; resolve: (v: boolean) => void; forced?: boolean } = {
        handled: false, resolve: (_v: boolean) => {},
      };
      const verdict = await new Promise<boolean>((resolve) => {
        let settled = false;
        const settle = (v: boolean) => {
          if (settled) return;
          settled = true;
          resolve(v);
        };
        detail.resolve = settle;
        window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED_EVENT, { detail }));
        if (!detail.handled) settle(true);
        // Escape hatch: a stuck renderer or a dialog that never resolves must
        // not leave the window unclosable. "Keep editing" still cancels.
        setTimeout(() => {
          detail.forced = true;
          settle(true);
        }, 30_000);
      });
      // A forced timeout must not wait for a sync approval that may never come.
      if (detail.forced) {
        quitting = true;
        await win.close().catch(() => {});
        return;
      }
      if (!verdict || !detail.handled) {
        if (verdict) {
          quitting = true;
          await win.close().catch(() => {});
        }
        return;
      }
      await new Promise<void>((resolve) => {
        const onApproved = () => {
          window.removeEventListener(QUIT_APPROVED_EVENT, onApproved);
          resolve();
        };
        window.addEventListener(QUIT_APPROVED_EVENT, onApproved);
      });
      quitting = true;
      await win.close().catch(() => {});
    });
  } catch {
    /* window API unavailable: fall back to beforeunload */
  }
}

/** Current Omarchy theme/accent, or null on non-Omarchy systems. */
export type OmarchyTheme = {
  name: string;
  mode: "dark" | "light";
  colors: Record<string, string>;
};

export async function getOmarchyTheme(): Promise<OmarchyTheme | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<OmarchyTheme | null>("omarchy_theme");
  } catch {
    return null;
  }
}
