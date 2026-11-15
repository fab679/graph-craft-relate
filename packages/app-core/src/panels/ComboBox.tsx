import { useEffect, useRef, useState } from "react";

export interface ComboOption {
  value: string;
  label: string;
  hint?: string;
}

/** Searchable combobox that expands in-flow (panel-safe: never clipped by popover scroll). */
export function ComboBox(p: {
  value: string;
  options: ComboOption[];
  onChange: (v: string) => void;
  ariaLabel: string;
  placeholder?: string;
  /** allow values not in the list (typed entry becomes a "Use …" row) */
  allowCustom?: boolean;
  customLabel?: (q: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const cur = p.options.find((o) => o.value === p.value);
  const query = q.trim().toLowerCase();
  const matches = query
    ? p.options.filter((o) => `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(query))
    : p.options;
  const custom: ComboOption[] = p.allowCustom && q.trim() && !p.options.some((o) => o.value.toLowerCase() === q.trim().toLowerCase())
    ? [{ value: q.trim(), label: (p.customLabel ?? ((s) => `Use "${s}"`))(q.trim()) }]
    : [];
  const shown = [...custom, ...matches];
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open ]);
  useEffect(() => {
    if (open) {
      setQ("");
      setHi(0);
    }
  }, [open ]);
  const pick = (v: string) => {
    p.onChange(v);
    setOpen(false);
  };
  return (
    <div className="combo" ref={root}>
      <button
        type="button"
        className="field combo-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={p.ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if ((e.key === "ArrowDown" || e.key === "Enter") && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span>{cur?.label ?? p.placeholder ?? "Select…"}</span>
        <span className="combo-caret" aria-hidden>▾</span>
      </button>
      {open && (
        <div className="combo-pop">
          <input
            className="field slim"
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            placeholder="Search…"
            aria-label={`Search ${p.ariaLabel}`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setHi(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setHi((h) => Math.min(h + 1, shown.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHi((h) => Math.max(h - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (shown[hi]) pick(shown[hi].value);
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setOpen(false);
              }
            }}
          />
          <div className="combo-list" role="listbox" aria-label={p.ariaLabel}>
            {shown.length === 0 && <div className="hint" style={{ padding: "4px 8px" }}>No matches.</div>}
            {shown.map((o, i) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === p.value}
                className={`combo-item${i === hi ? " hi" : ""}${o.value === p.value ? " on" : ""}`}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(o.value)}
              >
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
