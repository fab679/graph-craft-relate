/** One ledger row: open, inline rename/duplicate, type-to-confirm delete. */
import { useState } from "react";
import type { ProjectsApi } from "../hooks/useProjects";
import { shortTarget } from "../lib/redact";
import type { ProjectKind } from "../store";
import { Menu } from "./Menu";

const KIND_LABEL: Record<ProjectKind, string> = {
  opfs: "Local store",
  path: "Folder",
  bundle: "Bundle",
  endpoint: "Server",
  memory: "Memory",
};

/** File-backed kinds lose graph data on delete; registry-only kinds do not. */
const DESTRUCTIVE = (kind: ProjectKind): boolean =>
  kind === "opfs" || kind === "path" || kind === "bundle";

/** Compact relative time for the registry's last-touched stamp. */
function relTime(t?: number): string {
  if (!t) return "";
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function ProjectRow(p: { api: ProjectsApi; id: string; onEnter: () => void }) {
  const { api, id } = p;
  const r = api.list.find((x) => x.id === id);
  const [mode, setMode] = useState<"view" | "rename" | "duplicate" | "delete">("view");
  const [draft, setDraft] = useState("");
  if (!r) return null;
  const current = r.id === api.current;
  const busy = api.busy;
  const info = api.infos?.[r.id];
  const counts = info ? [
    info.nodes !== undefined ? `${info.nodes} nodes` : "",
    info.rels !== undefined ? `${info.rels} rels` : "",
  ].filter(Boolean).join(", ") : "";
  const size = info?.bytes !== undefined
    ? info.bytes < 1024 ? `${info.bytes} B` : `${Math.round(info.bytes / 1024)} KB`
    : "";

  const start = (m: "rename" | "duplicate" | "delete") => {
    setDraft(m === "duplicate" ? `${r.label} copy` : m === "rename" ? r.label : "");
    setMode(m);
  };
  const save = () => {
    const v = draft.trim();
    if (!v) return;
    const m = mode;
    setMode("view");
    if (m === "rename") void api.rename(r.id, v);
    else if (m === "duplicate") void api.duplicate(r.id, v);
  };

  if (mode !== "view") {
    const deleting = mode === "delete";
    const valid = deleting ? draft.trim() === r.label : draft.trim().length > 0;
    return (
      <tr className={current ? "pj-current" : undefined}>
        <td colSpan={4}>
          <div className="pj-inline">
            <div className="pj-fieldwrap" style={{ flex: 1, minWidth: "min(16rem, 100%)" }}>
              <label className="pj-label" htmlFor={`pj-${mode}-${r.id}`}>
                {deleting
                  ? `Delete ${r.label}? ${DESTRUCTIVE(r.kind) ? "This removes the project and its graph data." : "This removes it from the list. The database is untouched."}${current ? " It is open now, so the app switches to another project first." : ""} Type the name to confirm.`
                  : mode === "rename" ? `Rename ${r.label}` : `Duplicate ${r.label} as`}
              </label>
              <input
                id={`pj-${mode}-${r.id}`} className="pj-field" value={draft}
                autoComplete="off" autoFocus
                aria-invalid={deleting && draft !== "" && draft !== r.label}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && valid) { e.preventDefault(); if (!deleting) save(); else { setMode("view"); void api.remove(r.id); } } if (e.key === "Escape") setMode("view"); }}
              />
            </div>
            {deleting ? (
              <button
                type="button" className="pj-key pj-key--danger" disabled={busy || !valid}
                onClick={() => { setMode("view"); void api.remove(r.id); }}
              >
                Delete
              </button>
            ) : (
              <button type="button" className="pj-key" disabled={busy || !valid} onClick={save}>
                Save
              </button>
            )}
            <button type="button" className="pj-key" disabled={busy} onClick={() => setMode("view")}>
              Cancel
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr className={current ? "pj-current" : undefined}>
      <td data-th="Project">
        <button
          type="button" className="pj-name" disabled={busy}
          onClick={() => { if (current) p.onEnter(); else void api.open(r.id); }}
          title={current ? "Enter the canvas" : r.id}
        >
          {r.label}
        </button>
        <span className="pj-kind">{KIND_LABEL[r.kind]}</span>
      </td>
      <td data-th="Target">
        <span className="pj-target" title={r.detail || r.id}>{shortTarget(r.detail || r.id, r.kind)}</span>
        {counts && <span className="pj-kind">{counts} in database</span>}
        {size && <span className="pj-kind">{size}</span>}
        {r.updatedAt && <span className="pj-kind">Updated {relTime(r.updatedAt)}</span>}
      </td>
      <td data-th="State">
        {current ? <span className="pj-state">Open now</span> : <span className="pj-state pj-kind">—</span>}
      </td>
      <td data-th="Actions">
        <div className="pj-rowactions">
          <button
            type="button" className="pj-key" disabled={busy}
            title={current ? "Continue in the canvas" : `Open ${r.label}`}
            onClick={() => { if (current) p.onEnter(); else void api.open(r.id); }}
          >
            {current ? "Continue" : "Open"}
          </button>
          <Menu
            label={`More actions for ${r.label}`} buttonLabel="···" buttonTitle={`More actions for ${r.label}`}
            disabled={busy}
            items={[
              { key: "rename", label: "Rename", disabled: !api.caps.canRename, run: () => start("rename") },
              { key: "duplicate", label: "Duplicate", disabled: !api.caps.canDuplicate, run: () => start("duplicate") },
              { key: "bundle", label: "Bundle (.rl)", disabled: !(api.exportBundle && api.caps.canExportBundle), run: () => void api.exportBundle!(r.id) },
              { key: "export", label: "Export project", disabled: !(api.exportProject && api.caps.canExportProject), run: () => void api.exportProject!(r.id) },
              { key: "delete", label: current ? "Delete (switches project first)" : "Delete", danger: true, disabled: !api.caps.canDelete, run: () => start("delete") },
            ]}
          />
        </div>
      </td>
    </tr>
  );
}
