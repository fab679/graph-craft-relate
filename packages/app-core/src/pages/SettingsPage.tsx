/** Root settings: app-wide setup that lives outside any project. */
import { useEffect, useState } from "react";
import { useTheme } from "../hooks/useTheme";
import type { OmarchyApi } from "../hooks/omarchyTheme";
import type { McpTransport } from "../hooks/useMcpPoller";
import type { GraphStore, ProjectStore, Storage } from "../store";
import { ACCENT_ORDER, type Accent } from "../app/constants";
import { McpSetup } from "./McpSetup";

const ACCENT_LABEL: Record<Accent, string> = { indigo: "Indigo", forest: "Forest", sunset: "Sunset" };

export function SettingsPage(p: { transport?: McpTransport; store: GraphStore; storage: Storage; projects?: ProjectStore; projectLabel: string; onBack: () => void; omarchy?: OmarchyApi; version?: string }) {
  const theme = useTheme(p.storage, p.omarchy);
  const [cfg, setCfg] = useState<{ limit: number; per: number }>(() => {
    const cur = p.storage.load<{ limit?: number; per?: number }>("cfg", { limit: 1000, per: 15 });
    return { limit: cur.limit ?? 1000, per: cur.per ?? 15 };
  });
  const saveCfg = (next: { limit: number; per: number }) => {
    setCfg(next);
    p.storage.save("cfg", next);
  };
  const [defaultDir, setDefaultDir] = useState(() => p.projects?.defaultDir?.() ?? "");
  const [dirMsg, setDirMsg] = useState("");
  const saveDefaultDir = (value: string) => {
    setDefaultDir(value);
    p.projects?.setDefaultDir?.(value);
    setDirMsg(value.trim() ? "Saved." : "Using ~/Documents/GraphCraftRelate.");
  };
  const chooseDefaultDir = async () => {
    const picked = await p.projects?.chooseDefaultDir?.();
    if (picked) { setDefaultDir(picked); setDirMsg("Saved."); }
  };
  useEffect(() => {
    const prev = document.title;
    document.title = "Settings";
    return () => { document.title = prev; };
  }, []);
  return (
    <div className="projects-page">
      <div className="pj-wrap">
        <header className="pj-topbar">
          <span className="pj-wordmark pj-brand"><img src="/favicon.svg" alt="" width={28} height={28} />Graph Craft Relate</span>
          <button type="button" className="pj-pill" onClick={p.onBack}>
            Projects
          </button>
        </header>
        <div className="pj-head">
          <h1>Settings</h1>
          <p className="pj-lead">App-wide setup. Project data lives with each project.</p>
        </div>
        <h2 className="pj-sub">About</h2>
        <p className="pj-help">
          Graph Craft Relate {p.version ? `v${p.version}` : "web build"} · local-first ·
          embedded Relate
        </p>
        {theme.omarchyAvailable && (
          <>
            <h2 className="pj-sub">Omarchy</h2>
            <label className="pj-check">
              <input
                type="checkbox" checked={theme.followOmarchy}
                onChange={(e) => theme.setFollowOmarchy(e.target.checked)}
              />
              <span>
                Follow the Omarchy theme and accent
                {theme.omarchyName ? ` (${theme.omarchyName})` : ""}
              </span>
            </label>
            <p className="pj-help">
              This option appears only on Omarchy systems. It mirrors the current
              Omarchy theme mode and accent color; choosing a theme or accent below
              turns it off.
            </p>
          </>
        )}

        <h2 className="pj-sub">Accent for “{p.projectLabel || "this project"}”</h2>
        <div className="pj-accents" role="radiogroup" aria-label="Project accent color">
          {ACCENT_ORDER.map((a) => (
            <button
              key={a} type="button" className="pj-key pj-accent"
              role="radio" aria-checked={theme.accent === a}
              aria-pressed={theme.accent === a}
              onClick={() => theme.pickAccent(a)}
            >
              <span className="pj-swatch" data-accent={a} aria-hidden="true" />
              {ACCENT_LABEL[a]}
            </button>
          ))}
        </div>
        <p className="pj-help">Buttons, pills, and canvas chrome follow this color.</p>

        {p.projects?.capabilities.canCreateLocal && p.projects.setDefaultDir && (
          <>
            <h2 className="pj-sub">Default project folder</h2>
            <div className="pj-limits" style={{ alignItems: "end" }}>
              <label className="pj-fieldwrap">
                <span className="pj-label">New projects and agent-created projects go here</span>
                <input
                  className="pj-field" value={defaultDir}
                  placeholder="~/Documents/GraphCraftRelate"
                  onChange={(e) => setDefaultDir(e.target.value)}
                  onBlur={() => saveDefaultDir(defaultDir)}
                  onKeyDown={(e) => { if (e.key === "Enter") saveDefaultDir(defaultDir); }}
                />
              </label>
              <button type="button" className="pj-pill" onClick={() => void chooseDefaultDir()}>Choose…</button>
            </div>
            <p className="pj-help">
              Leave blank to use <code>~/Documents/GraphCraftRelate</code>. Agents call <code>create_project</code> into this folder
              without asking you to pick a folder. {dirMsg}
            </p>
          </>
        )}

        <h2 className="pj-sub">Search and scene limits</h2>
        <div className="pj-limits">
          <label className="pj-fieldwrap">
            <span className="pj-label">Max nodes per search</span>
            <input
              className="pj-field" type="number" min={10} max={10000}
              value={cfg.limit}
              onChange={(e) => saveCfg({ ...cfg, limit: Math.max(10, Math.min(10000, Math.round(+e.target.value || 1000))) })}
            />
          </label>
          <label className="pj-fieldwrap">
            <span className="pj-label">Neighbours per relationship</span>
            <input
              className="pj-field" type="number" min={1} max={100}
              value={cfg.per}
              onChange={(e) => saveCfg({ ...cfg, per: Math.max(1, Math.min(100, Math.round(+e.target.value || 15))) })}
            />
          </label>
        </div>
        <div className="row" style={{ marginTop: 6 }}>
          <button type="button" className="pj-pill" onClick={() => saveCfg({ ...cfg, limit: 10000 })}>All (10k)</button>
          <button type="button" className="pj-pill" onClick={() => saveCfg({ ...cfg, limit: 1000 })}>Subset (1k)</button>
        </div>
        <p className="pj-help">
          Caps pattern/search results and neighbour expansion. The scene can render up to 10,000 nodes; use the All (10k) button for a full small graph, or a lower value for a subset.
        </p>

        <h2 className="pj-sub">Agent access (MCP)</h2>
        <McpSetup transport={p.transport} store={p.store} />
      </div>
    </div>
  );
}
