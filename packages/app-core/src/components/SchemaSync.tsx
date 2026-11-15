import { useState } from "react";
import { createPortal } from "react-dom";
import { useMemo } from "react";
import type { SchemaCaps, SchemaDraft, SchemaPredDraft } from "../store";
import { ComboBox } from "../panels/ComboBox";
import { useDialogBehavior } from "../panels/Pickers";

/** Pre-save review: new categories and properties the sync is about to introduce. */
export function SchemaSyncDialog(p: {
  draft: SchemaDraft;
  caps: SchemaCaps;
  onApply: (d: SchemaDraft) => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const types = p.draft.types;
  const [preds, setPreds] = useState(p.draft.preds);
  useDialogBehavior(p.onClose);
  const host = useMemo(() => document.querySelector(".gc") ?? document.body, []);

  const setPred = (name: string, patch: Partial<SchemaPredDraft>) =>
    setPreds((rows) => rows.map((r) => (r.name === name ? { ...r, ...patch } : r)));
  const toggleTok = (name: string, t: string) =>
    setPreds((rows) => rows.map((r) => {
      if (r.name !== name) return r;
      const indexes = r.indexes.includes(t) ? r.indexes.filter((x) => x !== t) : [...r.indexes, t];
      return { ...r, indexes };
    }));

  return createPortal(
    <div className="gc-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div className="gc-dialog" role="dialog" aria-modal="true" aria-label="Schema changes">
        <div className="gc-dialog-head">
          <h2>Schema changes</h2>
          <button className="x" aria-label="Close" onClick={p.onClose}>✕</button>
        </div>
        <div className="gc-dialog-body">
          <p className="hint">Syncing introduces new schema. {p.caps.typeNoun}s are always created so new nodes stay searchable; uncheck {p.caps.propNoun.toLowerCase()}s to write them schemaless instead. Indexes rebuild in the background.</p>
          {!!types.length && <h4 className="sub">{p.caps.typeNoun}s (always created)</h4>}
          {types.map((t) => (
            <div key={t.name} className="row">
              <span className="pick-name">{t.name}</span>
              <span className="hint">{t.isNew ? `new · ${t.preds.length} fields` : `+${t.preds.length} fields`}</span>
            </div>
          ))}
          {!!preds.length && <h4 className="sub">{p.caps.propNoun}s</h4>}
          {preds.map((r) => (
            <div key={r.name} className="stack">
              <label className="check">
                <input
                  type="checkbox"
                  checked={r.on}
                  onChange={(e) => setPred(r.name, { on: e.target.checked })}
                />
                <span className="pick-name">{r.name}</span>
                <span className="hint">{r.sample}</span>
              </label>
              {r.on && (
                <div className="row">
                  {r.type === p.caps.edgeType ? (
                    p.caps.reversible(r.type) ? (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={r.rev}
                          onChange={(e) => setPred(r.name, { rev: e.target.checked })}
                        />
                        {p.caps.reverseLabel}
                      </label>
                    ) : <span className="hint">Traversable in both directions natively.</span>
                  ) : (
                    <>
                      <div style={{ width: 130, flex: "none" }}>
                        <ComboBox
                          value={r.type}
                          options={p.caps.scalarTypes.map((t) => ({ value: t, label: t }))}
                          onChange={(type) => setPred(r.name, { type, indexes: [...p.caps.defaultIndexes(type)] })}
                          ariaLabel={`Type for ${r.name}`}
                        />
                      </div>
                      <div className="chips" role="group" aria-label={`Indexes for ${r.name}`}>
                        {p.caps.indexTokens(r.type).map((t) => (
                          <button key={t} type="button" className="chip" aria-pressed={r.indexes.includes(t)} onClick={() => toggleTok(r.name, t)}>{t}</button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
          <div className="row">
            <button className="btn primary" onClick={() => p.onApply({ types, preds })}>Apply &amp; sync</button>
            <button className="btn" onClick={p.onSkip}>Sync without</button>
            <button className="btn" onClick={p.onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>,
    host,
  );
}
