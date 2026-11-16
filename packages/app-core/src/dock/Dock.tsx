import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, OmarchyLogo, type IconKey } from "../icons";
import { useDialogBehavior } from "../panels/Pickers";

export interface DockItem {
  id: string;
  label: string;
  icon: IconKey | "omarchy";
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  badge?: string | number;
  onClick: () => void;
}

/** Floating glass dock. Each button shows a caption on hover or keyboard focus. */
export function Dock({ groups, panel, footer, compact, groupMeta }: {
  groups: DockItem[][];
  panel?: ReactNode;
  footer?: ReactNode;
  /** MD/tablet: one button per group, opening a menu of that group's buttons. */
  compact?: boolean;
  groupMeta?: { label: string; icon: IconKey | "omarchy" }[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const close = (refocus: number | null) => {
    setOpen(null);
    if (refocus !== null) btnRefs.current[refocus]?.focus();
  };
  useEffect(() => {
    if (!compact || open === null) return;
    const onDown = (e: PointerEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(open); };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [compact, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!compact) setOpen(null); }, [compact]);
  return (
    <div className="dock-wrap" ref={wrapRef}>
      {panel}
      {compact ? (
        <nav className="dock compact" aria-label="Tools and panels">
          {groups.map((g, gi) => {
            const meta = groupMeta?.[gi] ?? { label: `Group ${gi + 1}`, icon: g[0]?.icon ?? "info" };
            const badge = g.find((it) => it.badge !== undefined && it.badge !== 0)?.badge;
            const anyOpen = g.some((it) => it.active);
            const isOpen = open === gi;
            return (
              <div className="dock-group" key={gi}>
                <button
                  ref={(el) => { btnRefs.current[gi] = el; }}
                  className="dock-btn"
                  data-tip={meta.label}
                  data-open={isOpen || anyOpen ? "true" : undefined}
                  aria-label={meta.label}
                  aria-expanded={isOpen}
                  aria-haspopup="true"
                  onClick={() => setOpen(isOpen ? null : gi)}
                >
                  {meta.icon === "omarchy" ? <OmarchyLogo mark className="dock-omarchy" /> : <Icon name={meta.icon} size={20} strokeWidth={1.8} />}
                  {badge !== undefined && <span className="dock-badge">{badge}</span>}
                </button>
                {isOpen && (
                  <div className="dock-menu" role="group" aria-label={meta.label}>
                    {g.map((it) => (
                      <button
                        key={it.id}
                        className="dock-menu-row"
                        data-on={it.active ? "true" : undefined}
                        aria-label={it.label}
                        aria-pressed={it.active}
                        disabled={it.disabled}
                        onClick={() => { close(gi); it.onClick(); }}
                      >
                        {it.icon === "omarchy" ? <OmarchyLogo mark className="dock-omarchy" /> : <Icon name={it.icon} size={18} strokeWidth={1.8} />}
                        <span>{it.label}</span>
                        {it.hint ? <kbd>{it.hint}</kbd> : null}
                        {it.badge !== undefined && it.badge !== 0 && <span className="dock-badge">{it.badge}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      ) : (
      <nav className="dock" aria-label="Tools and panels">
        {groups.map((g, gi) => (
          <div className="dock-group" key={gi}>
            {g.map((it) => (
              <button
                key={it.id}
                className="dock-btn"
                data-tip={it.hint ? `${it.label}  ${it.hint}` : it.label}
                data-open={it.active ? "true" : undefined}
                aria-pressed={it.active}
                aria-label={it.label}
                disabled={it.disabled}
                onClick={it.onClick}
              >
                {it.icon === "omarchy" ? <OmarchyLogo mark className="dock-omarchy" /> : <Icon name={it.icon} size={20} strokeWidth={1.8} />}
                {it.badge !== undefined && it.badge !== 0 && <span className="dock-badge">{it.badge}</span>}
              </button>
            ))}
          </div>
        ))}
      </nav>
      )}
      {footer}
    </div>
  );
}

/** Full-overlay modal hosting a panel's large view (schema, algorithms). */
export function PanelModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useDialogBehavior(onClose);
  return (
    <div
      className="gc-dialog-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gc-dialog huge" role="dialog" aria-modal="true" aria-label={title}>
        <div className="gc-dialog-head">
          <h2>{title}</h2>
          <button className="x" aria-label="Close dialog" onClick={onClose}><Icon name="close" size={16} strokeWidth={1.8} /></button>
        </div>
        <div className="gc-dialog-body">{children}</div>
      </div>
    </div>
  );
}

export function Popover({ title, wide, onClose, actions, children }: { title: string; wide?: boolean; onClose: () => void; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className={`pop ${wide ? "wide" : ""}`} aria-label={title}>
      <header className="pop-head">
        <h2>{title}</h2>
        <div className="row">
          {actions}
          <button className="x" aria-label="Close panel" onClick={onClose}><Icon name="close" size={16} strokeWidth={1.8} /></button>
        </div>
      </header>
      <div className="pop-body">{children}</div>
    </section>
  );
}
