/**
 * Desktop update notifier: checks the signed Tauri updater feed on launch and
 * every six hours, then downloads/installs in place. The web build renders
 * nothing. Signing keys and the feed are release-owned; no credentials ship
 * in the app.
 */
import { useEffect, useRef, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { isDesktop } from "./store/drivers/sidecar-cmd";
import "./update-toast.css";

type Phase = "idle" | "checking" | "available" | "downloading" | "ready" | "error";

type State = {
  phase: Phase;
  version?: string;
  notes?: string;
  pct?: number;
  error?: string;
};

const CHECK_EVENT = "graphcraft-check-updates";

export function UpdateToast() {
  const [state, setState] = useState<State>({ phase: "idle" });
  const [hidden, setHidden] = useState(false);
  const updateRef = useRef<Update | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!isDesktop()) return;
    (window as unknown as { __graphCraftUpdates?: boolean }).__graphCraftUpdates = true;

    const run = async (manual = false) => {
      if (busy.current) return;
      busy.current = true;
      if (manual) setState({ phase: "checking" });
      try {
        const update = await check();
        if (!update) {
          if (manual) setState({ phase: "idle" });
          return;
        }
        updateRef.current = update;
        setHidden(false);
        setState({
          phase: "available",
          version: update.version,
          notes: update.body?.trim() || "",
        });
      } catch (e) {
        // Auto-check failures are silent (offline, feed not published yet).
        if (manual) setState({ phase: "error", error: e instanceof Error ? e.message : "Update check failed" });
      } finally {
        busy.current = false;
      }
    };

    const onManual = () => void run(true);
    window.addEventListener(CHECK_EVENT, onManual);
    const first = window.setTimeout(() => void run(false), 6000);
    const every = window.setInterval(() => void run(false), 6 * 60 * 60 * 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
      window.removeEventListener(CHECK_EVENT, onManual);
      (window as unknown as { __graphCraftUpdates?: boolean }).__graphCraftUpdates = false;
      updateRef.current?.close?.();
    };
  }, []);

  if (!isDesktop() || hidden || state.phase === "idle" || state.phase === "checking") return null;

  const install = async () => {
    const update = updateRef.current;
    if (!update) return;
    setState((s) => ({ ...s, phase: "downloading", pct: 0 }));
    let total = 0;
    let done = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          done = 0;
          setState((s) => ({ ...s, pct: 0 }));
        } else if (event.event === "Progress") {
          done += event.data.chunkLength;
          const pct = total > 0 ? Math.min(99, Math.round((done / total) * 100)) : undefined;
          setState((s) => ({ ...s, pct }));
        } else if (event.event === "Finished") {
          setState((s) => ({ ...s, phase: "ready", pct: 100 }));
        }
      });
      setState((s) => ({ ...s, phase: "ready", pct: 100 }));
    } catch (e) {
      setState((s) => ({
        ...s,
        phase: "error",
        error: e instanceof Error ? e.message : "Update install failed",
      }));
    }
  };

  return (
    <div className="upd-toast" role="status" aria-live="polite">
      <div className="upd-head">
        <strong>
          {state.phase === "available" && `Update ${state.version} available`}
          {state.phase === "downloading" && "Downloading update…"}
          {state.phase === "ready" && "Update ready"}
          {state.phase === "error" && "Update problem"}
        </strong>
        <button
          type="button" className="upd-x" aria-label="Dismiss update"
          onClick={() => { setHidden(true); if (state.phase !== "downloading") updateRef.current?.close?.(); }}
        >
          ×
        </button>
      </div>
      {state.notes && state.phase === "available" && <p className="upd-notes">{state.notes}</p>}
      {state.phase === "downloading" && (
        <div className="upd-bar" aria-hidden="true">
          <span style={{ width: `${state.pct ?? 8}%` }} />
        </div>
      )}
      {state.phase === "error" && <p className="upd-notes">{state.error}</p>}
      <div className="upd-actions">
        {state.phase === "available" && (
          <>
            <button type="button" className="upd-btn" onClick={() => setHidden(true)}>Later</button>
            <button type="button" className="upd-btn upd-primary" onClick={() => void install()}>
              Install &amp; restart
            </button>
          </>
        )}
        {state.phase === "downloading" && <span className="upd-meta">{state.pct != null ? `${state.pct}%` : "Working…"}</span>}
        {state.phase === "ready" && (
          <button type="button" className="upd-btn upd-primary" onClick={() => void relaunch()}>
            Restart now
          </button>
        )}
        {state.phase === "error" && (
          <button type="button" className="upd-btn" onClick={() => window.dispatchEvent(new Event(CHECK_EVENT))}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
