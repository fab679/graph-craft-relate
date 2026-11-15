import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ICONS, ICON_GROUPS } from "@graph-craft/canvas";
import { Icon } from "../icons";
import { NodeIcon } from "./NodeIcon";

/**
 * Dialogs portal into the `.gc` overlay root (never the popover): `.gc` sets
 * no filter/transform, so `position: fixed` reaches the viewport while the
 * glass tokens and control styles still apply. Falls back to body.
 */
function usePortalHost() {
  const [host] = useState(() => (typeof document === "undefined" ? null : document.querySelector(".gc") ?? document.body));
  return host;
}

/** Escape closes (before the app-wide shortcut handler); focus returns to the opener. */
export function useDialogBehavior(onClose: () => void) {
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      opener?.focus?.();
    };
  }, [onClose, opener]);
}

function DialogShell(p: { label: string; title: string; onClose: () => void; children: React.ReactNode }) {
  const host = usePortalHost();
  useDialogBehavior(p.onClose);
  if (!host) return null;
  return createPortal(
    <div className="gc-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div className="gc-dialog" role="dialog" aria-modal="true" aria-label={p.label}>
        <div className="gc-dialog-head">
          <h2>{p.title}</h2>
          <button className="x" aria-label="Close dialog" onClick={p.onClose}>
            <Icon name="close" size={16} strokeWidth={1.8} />
          </button>
        </div>
        <div className="gc-dialog-body">{p.children}</div>
      </div>
    </div>,
    host,
  );
}

/** Searchable, grouped icon picker showing the glyphs themselves. */
export function IconPickerDialog({ value, onPick, onClose }: { value: string; onPick: (name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const all = useMemo(() => ["", ...Object.keys(ICONS)], []);
  const query = q.trim().toLowerCase();
  const names = query ? all.filter((n) => (n || "none").toLowerCase().includes(query)) : all;

  const button = (name: string) => (
    <button
      key={name || "none"}
      type="button"
      title={name || "No icon"}
      aria-label={name || "No icon"}
      aria-pressed={value === name}
      onClick={() => {
        onPick(name);
        onClose();
      }}
    >
      <NodeIcon name={name} />
    </button>
  );

  return (
    <DialogShell label="Choose icon" title="Icon" onClose={onClose}>
      <input
        className="field"
        autoFocus
        placeholder={`Search ${all.length} icons`}
        aria-label="Search icons"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {names.length === 0 && <p className="hint">No icons match “{q.trim()}”.</p>}
      {query ? (
        <div className="icon-grid">{names.map(button)}</div>
      ) : (
        <>
          <div className="icon-grid">{button("")}</div>
          {Object.entries(ICON_GROUPS).map(([group, groupNames]) => (
            <div key={group}>
              <h3 className="sub" style={{ marginTop: 8 }}>{group}</h3>
              <div className="icon-grid">
                {groupNames.filter((n) => n in ICONS).map(button)}
              </div>
            </div>
          ))}
        </>
      )}
    </DialogShell>
  );
}

export interface PropOption {
  name: string;
  sample: string;
  count: number;
  thumb?: string;
  type?: string;
}

export interface CategoryStyle {
  color?: string;
  caption?: string;
  icon?: string;
  imageProp?: string;
}

export interface FieldSample {
  sample: string;
  count: number;
  raw?: unknown;
}

/** Caption + image picker for one category; stays open so both can be set in one visit. */
export function LabelPickerDialog(p: {
  typeName: string;
  options: PropOption[];
  caption: string;
  imageProp: string;
  onPatch: (patch: { caption?: string; imageProp?: string }) => void;
  onClose: () => void;
}) {
  const rows = (field: "caption" | "imageProp", noneLabel: string, withThumbs: boolean) => {
    const value = field === "caption" ? p.caption : p.imageProp;
    const set = (name: string) =>
      p.onPatch(field === "caption" ? { caption: name || undefined } : { imageProp: name || undefined });
    return (
      <>
        <button type="button" className="pick-row" data-on={value === ""} onClick={() => set("")}>
          <span className="pick-name">{noneLabel}</span>
        </button>
        {p.options.map((o) => (
          <button
            key={o.name}
            type="button"
            className="pick-row"
            data-on={value === o.name}
            title={o.sample || o.name}
            onClick={() => set(o.name)}
          >
            {withThumbs && o.thumb && (
              <img
                className="pick-thumb"
                src={o.thumb}
                alt=""
                loading="lazy"
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
              />
            )}
            <span className="pick-name">{o.name}</span>
            {o.type && <code className="type-chip">{o.type}</code>}
            <span className="pick-sample">{o.sample}</span>
            <span className="count">{o.count}</span>
          </button>
        ))}
      </>
    );
  };
  return (
    <DialogShell label={`Labels for ${p.typeName}`} title={p.typeName} onClose={p.onClose}>
      <h3 className="sub">Caption</h3>
      {!p.options.length && <p className="hint">No properties on these nodes yet.</p>}
      {rows("caption", "Auto", false)}
      <h3 className="sub" style={{ marginTop: 8 }}>Image property</h3>
      {rows("imageProp", "None", true)}
    </DialogShell>
  );
}

