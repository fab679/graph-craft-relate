/** Projects page: the standalone project ledger (top bar, table, create). */
import { useEffect, useState } from "react";
import { useProjects } from "../hooks/useProjects";
import { useTheme } from "../hooks/useTheme";
import { redactPaths } from "../lib/redact";
import type { McpTransport } from "../hooks/useMcpPoller";
import type { FileSystem } from "../files/files";
import { McpSetup } from "./McpSetup";
import type { GraphStore, ProjectStore, Storage } from "../store";
import { Icon, OmarchyLogo } from "../icons";
import { Menu } from "./Menu";
import { ProjectRow } from "./ProjectRow";
import { CreateProject } from "./CreateProject";
import { Neo4jImportModal } from "./Neo4jImportModal";

function readHashQuery(): string {
  const h = location.hash;
  const qi = h.indexOf("?");
  if (qi < 0) return "";
  try {
    return new URLSearchParams(h.slice(qi + 1)).get("q") ?? "";
  } catch {
    return "";
  }
}

export function ProjectsPage(p: { projects: ProjectStore; storage: Storage; fs?: FileSystem; mcpTransport?: McpTransport; store?: GraphStore; onBack: () => void; onLogout?: () => void }) {
  const api = useProjects(p.projects);
  const theme = useTheme(p.storage);
  const [filter, setFilter] = useState(readHashQuery);
  const [page, setPage] = useState(0);
  const [setupOpen, setSetupOpen] = useState(false);
  const [neo4jOpen, setNeo4jOpen] = useState(false);
  const PAGE_SIZE = 10;
  const canNeo4j = typeof p.projects.neo4jImport === "function";
  useEffect(() => {
    if (!setupOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSetupOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setupOpen]);
  const currentKind = api.list.find((r) => r.id === api.current)?.kind;
  const showData = !!p.fs && (currentKind === "path" || currentKind === "bundle");
  useEffect(() => {
    const prev = document.title;
    document.title = "Projects";
    const onHash = () => setFilter(readHashQuery());
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.title = prev;
    };
  }, []);
  const setQ = (q: string) => {
    setFilter(q);
    setPage(0);
    const h = q.trim() ? `#/projects?q=${encodeURIComponent(q.trim())}` : "#/projects";
    history.replaceState(null, "", h);
  };

  const q = filter.trim().toLowerCase();
  const rows = api.list.filter((r) =>
    !q || r.label.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const firstRow = rows.length ? safePage * PAGE_SIZE + 1 : 0;
  const lastRow = Math.min(rows.length, (safePage + 1) * PAGE_SIZE);
  const listFailed = api.loaded && api.list.length === 0 && api.msg !== "";
  const infos = Object.values(api.infos ?? {});
  const sumNodes = infos.reduce((n, i) => n + (i.nodes ?? 0), 0);
  const sumRels = infos.reduce((n, i) => n + (i.rels ?? 0), 0);

  return (
    <div className="projects-page">
      <div className="pj-wrap">
        <header className="pj-topbar">
          <span className="pj-wordmark pj-brand"><img src="/favicon.svg" alt="" width={28} height={28} />Graph Craft Relate</span>
          <button type="button" className="pj-pill pj-pill--primary" onClick={p.onBack}>
            Back to canvas{api.currentLabel ? ` · ${api.currentLabel}` : ""}
          </button>
          {theme.omarchyAvailable && (
            <button
              type="button"
              className={`pj-pill pj-pill--icon pj-omarchy${theme.followOmarchy ? " on" : ""}`}
              onClick={() => theme.setFollowOmarchy(!theme.followOmarchy)}
              title={theme.followOmarchy ? "Following Omarchy (click to stop)" : "Use the Omarchy theme"}
              aria-label={theme.followOmarchy ? "Following Omarchy. Click to stop." : "Use the Omarchy theme."}
              aria-pressed={theme.followOmarchy}
            >
              <OmarchyLogo className="pj-omarchy-logo" />
            </button>
          )}
          <button
            type="button" className="pj-pill pj-pill--icon" onClick={theme.cycleTheme}
            title={`Theme: ${theme.followOmarchy ? "Omarchy" : theme.themeChoice}. Switch to ${theme.nextTheme}`}
            aria-label={`Theme: ${theme.followOmarchy ? "Omarchy" : theme.themeChoice}. Switch to ${theme.nextTheme}`}
          >
            <Icon name={theme.theme === "dark" ? "sun" : "moon"} size={16} />
            <span className="pj-theme-label">
              {theme.followOmarchy ? "Omarchy" : theme.themeChoice === "system" ? "System" : theme.themeChoice === "dark" ? "Dark" : "Light"}
            </span>
          </button>
          <Menu
            label="Pages and setup" buttonClassName="pj-pill" buttonTitle="Pages and setup"
            buttonLabel={(
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
                <line x1="2" y1="4.5" x2="14" y2="4.5" />
                <line x1="2" y1="8" x2="14" y2="8" />
                <line x1="2" y1="11.5" x2="14" y2="11.5" />
              </svg>
            )}
            items={[
              { key: "data", label: "Data", disabled: !showData, run: () => { location.hash = "#/data"; } },
              { key: "settings", label: "Settings", run: () => { location.hash = "#/settings"; } },
              { key: "agents", label: "Agent setup", run: () => setSetupOpen(true) },
              ...(p.onLogout ? [{ key: "logout", label: "Log out", danger: true, run: p.onLogout }] : []),
            ]}
          />
        </header>

        <div className="pj-head">
          <h1>Projects</h1>
          <p className="pj-lead">Every graph this app knows, and the one currently open.</p>
          <p className="pj-count" aria-live="polite">
            {api.list.length === 1 ? "1 project" : `${api.list.length} projects`}
            {infos.length > 0 ? ` · ${sumNodes} nodes · ${sumRels} relationships in database` : ""}
          </p>
        </div>

        {api.caps.canCreateLocal && (
          <CreateProject api={api} onNeo4j={canNeo4j ? () => setNeo4jOpen(true) : undefined} />
        )}

        <div className="pj-toolbar">
          <div className="pj-fieldwrap">
            <label className="pj-label" htmlFor="pj-filter">Filter projects</label>
            <input
              id="pj-filter" className="pj-field" value={filter}
              placeholder="Name or target" autoComplete="off"
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button type="button" className="pj-key" disabled={api.busy} onClick={() => void api.refresh()}>
            Refresh
          </button>
        </div>

        {!api.loaded ? (
          <div aria-hidden="true">
            <div className="pj-skel"><i /><i /></div>
            <div className="pj-skel"><i /><i /></div>
            <div className="pj-skel"><i /><i /></div>
          </div>
        ) : listFailed ? (
          <div className="pj-error">
            <p><strong>The project list failed to load.</strong></p>
            <p>{redactPaths(api.msg)}</p>
            <button type="button" className="pj-key" onClick={() => void api.refresh()}>Try again</button>
          </div>
        ) : api.list.length === 0 ? (
          <div className="pj-empty">
            <p>No projects yet. Name one above and it opens right away.</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="pj-empty">
            <p>No projects match {filter.trim()}.</p>
            <button type="button" className="pj-key" onClick={() => setQ("")}>Clear filter</button>
          </div>
        ) : (
          <table className="pj-ledger pj-ledger--projects">
            <caption className="pj-sr">Projects</caption>
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Target</th>
                <th scope="col">State</th>
                <th scope="col"><span className="pj-sr">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r) => (
                <ProjectRow key={r.id} api={api} id={r.id} onEnter={p.onBack} />
              ))}
            </tbody>
          </table>
        )}
        {rows.length > PAGE_SIZE && (
          <nav className="pj-pager" aria-label="Project pages">
            <button type="button" className="pj-key" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
              Previous
            </button>
            <span className="pj-pager-info">
              Page {safePage + 1} of {pageCount} · {firstRow}–{lastRow} of {rows.length}
            </span>
            <button type="button" className="pj-key" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
              Next
            </button>
          </nav>
        )}

        <p className="pj-status" role="status">{redactPaths(api.msg)}</p>
      </div>
      <span className="pj-sr" role="status">{!api.loaded ? "Loading projects" : ""}</span>
      {setupOpen && p.store && (
        <div
          className="pj-modal-backdrop"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setSetupOpen(false); }}
        >
          <div className="pj-modal" role="dialog" aria-modal="true" aria-label="Agent setup">
            <div className="pj-modal-head">
              <h2>Agent setup</h2>
              <button type="button" className="pj-key" autoFocus onClick={() => setSetupOpen(false)}>
                Close
              </button>
            </div>
            <div className="pj-modal-body">
              <McpSetup transport={p.mcpTransport} store={p.store} />
            </div>
          </div>
        </div>
      )}
      {neo4jOpen && canNeo4j && (
        <Neo4jImportModal
          projects={p.projects}
          onClose={() => setNeo4jOpen(false)}
          onOpen={(id) => { setNeo4jOpen(false); void api.open(id); }}
        />
      )}
    </div>
  );
}
