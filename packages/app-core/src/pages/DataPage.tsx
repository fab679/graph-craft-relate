/**
 * Data page: per-project data folder (files for later import) plus the
 * embedded-database manager (info, backup, restore, wipe). Desktop
 * directory projects only; bundles show the database section.
 */
import { useCallback, useEffect, useState } from "react";
import { OPEN_FILE_EVENT } from "../app/constants";
import { redactPaths } from "../lib/redact";
import { crumbs, isBundle, isPerspective, sortEntries, type FileEntry, type FileSystem } from "../files/files";
import type { DbBackup, DbInfo, DbManager, GraphStore, ProjectRef } from "../store";

type Mode =
  | { k: "view" }
  | { k: "mkdir" }
  | { k: "rename"; entry: FileEntry }
  | { k: "delete"; entry: FileEntry }
  | { k: "restore"; backup: DbBackup }
  | { k: "wipe" };

function bytes(n: number | undefined): string {
  if (n === undefined) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function DataPage(p: {
  fs: FileSystem;
  store: GraphStore;
  project: ProjectRef;
  projectDir: string;
  onBack: () => void;
}) {
  const { fs, store } = p;
  const db: DbManager | null = store.database?.() ?? null;
  const [dir, setDir] = useState(`${p.projectDir}/files`);
  const [rows, setRows] = useState<FileEntry[]>([]);
  const [filter, setFilter] = useState("");
  const [mode, setMode] = useState<Mode>({ k: "view" });
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<DbInfo | null>(null);
  const [backups, setBackups] = useState<DbBackup[]>([]);

  const refresh = useCallback(async (d: string) => {
    setBusy(true);
    try {
      const list = await fs.list(d).catch(() => [] as FileEntry[]);
      setRows(sortEntries(list.filter((e) => !e.name.startsWith("."))));
      setMsg("");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not list the folder");
      setRows([]);
    } finally {
      setBusy(false);
    }
  }, [fs]);

  const refreshDb = useCallback(async () => {
    if (!db) return;
    try {
      setInfo(await db.info());
      setBackups(await db.listBackups());
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Database info failed");
    }
  }, [db]);

  useEffect(() => { void refresh(dir); }, [refresh, dir]);
  useEffect(() => { void refreshDb(); }, [refreshDb]);

  const run = async (verb: string, fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(`${verb}…`);
    try {
      await fn();
      await refresh(dir);
      setMsg(`${verb} done`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : `${verb} failed`);
    } finally {
      setBusy(false);
    }
  };

  const openEntry = async (e: FileEntry) => {
    if (e.kind === "dir") {
      setDir(e.path);
      setMode({ k: "view" });
      return;
    }
    if (isPerspective(e.name)) {
      await run(`Importing ${e.name}`, async () => {
        const text = await fs.readText(e.path);
        p.onBack();
        setTimeout(() => window.dispatchEvent(
          new CustomEvent(OPEN_FILE_EVENT, { detail: { name: e.name, text } }),
        ), 0);
      });
    }
  };

  const upload = () =>
    run("Uploading", async () => {
      const picked = await fs.pickFiles("Choose files to keep in the project");
      for (const src of picked) {
        const name = src.split(/[/\\]/).pop() || "file";
        await fs.copyFile(src, `${dir.replace(/\/$/, "")}/${name}`);
      }
      if (!picked.length) setMsg("No files chosen");
    });

  const commitInline = () => {
    if (mode.k === "mkdir" && draft.trim()) {
      const name = draft.trim();
      setMode({ k: "view" });
      setDraft("");
      void run("Creating folder", () => fs.mkdir(`${dir.replace(/\/$/, "")}/${name}`));
    } else if (mode.k === "rename" && draft.trim()) {
      const target = mode.entry;
      const name = draft.trim();
      setMode({ k: "view" });
      setDraft("");
      void run("Renaming", () => fs.rename(target.path, `${dir.replace(/\/$/, "")}/${name}`));
    } else if (mode.k === "delete" && draft.trim() === mode.entry.name) {
      const target = mode.entry;
      setMode({ k: "view" });
      setDraft("");
      void run("Deleting", () => fs.remove(target.path, target.kind === "dir"));
    } else if (mode.k === "restore" && db) {
      setMode({ k: "view" });
      setDraft("");
      const path = mode.backup.path;
      void run("Restoring", async () => { await db.restore(path); await refreshDb(); });
    } else if (mode.k === "wipe" && db && draft.trim() === p.project.label) {
      setMode({ k: "view" });
      setDraft("");
      void run("Wiping", async () => { await db.wipe(); await refreshDb(); });
    }
  };
  const inlineValid =
    (mode.k === "mkdir" || mode.k === "rename") ? draft.trim().length > 0
    : mode.k === "delete" ? draft.trim() === mode.entry.name
    : mode.k === "restore" ? draft.trim() === mode.backup.name
    : mode.k === "wipe" ? draft.trim() === p.project.label
    : false;

  const q = filter.trim().toLowerCase();
  const shown = rows.filter((r) => !q || r.name.toLowerCase().includes(q));
  const trail = crumbs(dir);

  return (
    <div className="projects-page">
      <div className="pj-wrap">
        <header className="pj-topbar">
          <span className="pj-wordmark pj-brand"><img src="/favicon.svg" alt="" width={28} height={28} />Graph Craft Relate</span>
          <button type="button" className="pj-pill" onClick={p.onBack}>Projects</button>
        </header>

        <div className="pj-head">
          <h1>Data</h1>
          <p className="pj-lead">{p.project.label}: its database and its files, in one place.</p>
          <p className="pj-count" aria-live="polite">
            {info ? `${info.nodes ?? "—"} nodes, ${info.rels ?? "—"} rels, ${bytes(info.bytes)}` : "Reading database…"}
          </p>
        </div>

        <h2 className="pj-sub">Database</h2>
        {!db && <p className="pj-help">Database management needs the desktop app.</p>}
        {db && info && (
          <div className="pj-inline">
            <span className="pj-kind">{info.layout ?? "store"} · {info.storePath}</span>
          </div>
        )}
        {db && (
          <div className="pj-inline" style={{ marginTop: 8 }}>
            <button type="button" className="pj-key" disabled={busy} onClick={() => void run("Backing up", async () => { await db.backup(); await refreshDb(); })}>
              Back up now
            </button>
            <button
              type="button" className="pj-key" disabled={busy || !backups.length}
              onClick={() => { setDraft(""); setMode({ k: "restore", backup: backups[0] }); }}
              title={backups.length ? `Restore ${backups[0].name}` : "No backups yet"}
            >
              Restore latest
            </button>
            <button type="button" className="pj-key" disabled={busy} onClick={() => { setDraft(""); setMode({ k: "wipe" }); }}>
              Wipe data
            </button>
            <button type="button" className="pj-key" disabled={busy} onClick={() => void fs.reveal(p.projectDir).catch((e) => setMsg(e instanceof Error ? e.message : String(e)))}>
              Show in folder
            </button>
          </div>
        )}
        {db && !!backups.length && (
          <div className="pj-inline" style={{ marginTop: 8 }}>
            <span className="pj-kind">Backups: {backups.map((b) => b.name).join(", ")}</span>
          </div>
        )}

        <h2 className="pj-sub">Files</h2>
        <p className="pj-help">Kept inside the project for later imports. Anything here travels with the project folder.</p>

        <nav className="pj-inline" aria-label="Breadcrumb" style={{ marginTop: 12 }}>
          {trail.map((c, i) => (
            <span key={c.path} className="pj-inline">
              {i > 0 && <span aria-hidden="true">/</span>}
              <button type="button" className="pj-key" disabled={busy} onClick={() => setDir(c.path)}>
                {c.label}
              </button>
            </span>
          ))}
        </nav>

        <div className="pj-toolbar">
          <div className="pj-fieldwrap">
            <label className="pj-label" htmlFor="pj-data-filter">Filter</label>
            <input
              id="pj-data-filter" className="pj-field" value={filter}
              placeholder="Name…" autoComplete="off"
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <button type="button" className="pj-key" disabled={busy} onClick={upload}>
            Upload files
          </button>
          <button
            type="button" className="pj-key" disabled={busy}
            onClick={() => { setDraft(""); setMode({ k: "mkdir" }); }}
          >
            New folder
          </button>
          <button type="button" className="pj-key" disabled={busy} onClick={() => void refresh(dir)}>
            Refresh
          </button>
        </div>

        {mode.k !== "view" && (
          <div className="pj-inline" style={{ marginTop: 12 }}>
            <div className="pj-fieldwrap" style={{ flex: 1, minWidth: "min(16rem, 100%)" }}>
              <label className="pj-label" htmlFor="pj-data-inline">
                {mode.k === "mkdir" && "Folder name"}
                {mode.k === "rename" && `Rename ${mode.entry.name} to`}
                {mode.k === "delete" && `Delete ${mode.entry.name}?${mode.entry.kind === "dir" ? " This removes the folder and everything in it." : ""} Type the name to confirm.`}
                {mode.k === "restore" && `Restore ${mode.backup.name}? This replaces the current graph. Type the backup name to confirm.`}
                {mode.k === "wipe" && `Wipe all graph data? This cannot be undone. Type the project name to confirm.`}
              </label>
              <input
                id="pj-data-inline" className="pj-field" value={draft}
                autoComplete="off" autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && inlineValid) { e.preventDefault(); commitInline(); }
                  if (e.key === "Escape") { setMode({ k: "view" }); setDraft(""); }
                }}
              />
            </div>
            <button
              type="button" className={mode.k === "delete" || mode.k === "wipe" ? "pj-key pj-key--danger" : "pj-key"}
              disabled={busy || !inlineValid} onClick={commitInline}
            >
              {mode.k === "delete" ? "Delete" : mode.k === "restore" ? "Restore" : mode.k === "wipe" ? "Wipe" : "Save"}
            </button>
            <button type="button" className="pj-key" disabled={busy} onClick={() => { setMode({ k: "view" }); setDraft(""); }}>
              Cancel
            </button>
          </div>
        )}

        <table className="pj-ledger">
          <caption className="pj-sr">Project files</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Kind</th>
              <th scope="col"><span className="pj-sr">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.path}>
                <td data-th="Name">
                  <button
                    type="button" className="pj-name" disabled={busy}
                    onClick={() => void openEntry(r)}
                    title={r.kind === "dir" ? "Open folder" : isBundle(r.name) ? "Bundle (open it from Projects)" : isPerspective(r.name) ? "Import perspective" : r.path}
                  >
                    {r.name}
                  </button>
                </td>
                <td data-th="Kind">
                  <span className="pj-kind">
                    {r.kind === "dir" ? "Folder" : isBundle(r.name) ? "Bundle" : isPerspective(r.name) ? "Perspective" : "File"}
                  </span>
                </td>
                <td data-th="Actions">
                  <div className="pj-rowactions">
                    <button type="button" className="pj-key" disabled={busy} onClick={() => { setDraft(r.name); setMode({ k: "rename", entry: r }); }}>
                      Rename
                    </button>
                    <button type="button" className="pj-key" disabled={busy} onClick={() => { setDraft(""); setMode({ k: "delete", entry: r }); }}>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="pj-help">{q ? `No files match ${filter.trim()}.` : "No files yet. Upload some to keep them with the project."}</p>}

        <p className="pj-status" role="status">{redactPaths(msg)}</p>
      </div>
    </div>
  );
}
