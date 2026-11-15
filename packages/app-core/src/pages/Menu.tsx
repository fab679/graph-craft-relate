/** Small dropdown menu for page chrome (ledger rows, top bars). */
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface MenuItem {
  key: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  run: () => void;
}

export function Menu(p: {
  label: string;
  buttonLabel: ReactNode;
  buttonClassName?: string;
  buttonTitle?: string;
  disabled?: boolean;
  items: MenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open ]);
  const visible = p.items.filter((i) => !i.disabled);
  if (!visible.length) return null;
  return (
    <div className="pj-rowmenu" ref={ref}>
      <button
        type="button" className={p.buttonClassName ?? "pj-key"} disabled={p.disabled}
        aria-haspopup="menu" aria-expanded={open} aria-label={p.label} title={p.buttonTitle ?? p.label}
        onClick={() => setOpen(!open)}
      >
        {p.buttonLabel}
      </button>
      {open && (
        <div className="pj-menu" role="menu" aria-label={p.label}>
          {visible.map((it) => (
            <button
              key={it.key} type="button" role="menuitem" className="pj-menuitem"
              data-danger={it.danger ? "true" : undefined}
              onClick={() => { setOpen(false); it.run(); }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
