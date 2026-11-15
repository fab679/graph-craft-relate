import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  /** third button (e.g. Discard beside Sync): danger-styled, between Cancel and Confirm */
  altLabel?: string;
  onAlt?: () => void;
}

/** Small in-app confirmation dialog. Browser alert/confirm never interrupts the board. */
export function ConfirmDialog({ dialog, onClose }: { dialog: ConfirmOptions | null; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const buttons = () => Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    buttons()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const list = buttons();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      previous?.focus?.();
    };
  }, [dialog]);

  if (!dialog || typeof document === "undefined") return null;
  return createPortal(
    <div
      className="gc-dialog-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <h2 id="dialog-title">{dialog.title}</h2>
        <p>{dialog.message}</p>
        <div className="dialog-actions">
          <button className="btn" type="button" onClick={onClose}>{dialog.cancelLabel ?? "Cancel"}</button>
          {dialog.altLabel && (
            <button
              className="btn danger"
              type="button"
              onClick={() => {
                dialog.onAlt?.();
                onClose();
              }}
            >
              {dialog.altLabel}
            </button>
          )}
          <button
            className={`btn ${dialog.danger ? "danger" : "primary"}`}
            type="button"
            onClick={() => {
              dialog.onConfirm();
              onClose();
            }}
          >
            {dialog.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>,
    document.querySelector(".gc") ?? document.body,
  );
}
