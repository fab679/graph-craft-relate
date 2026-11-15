import { useEffect, useState } from "react";
import type { SchemaCaps, SchemaView } from "../store";

/** Detect missing search capabilities and enable them (per-backend schema statements). */
export function SchemaPanel(p: { schema: SchemaView; caps: SchemaCaps; onAlter: (stmts: string[], what: string) => void }) {
  const [tok, setTok] = useState<Record<string, string[]>>({});
  const [rev, setRev] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setTok(Object.fromEntries(p.schema.props.map((x) => [x.name, [...x.indexes]])));
    setRev(Object.fromEntries(p.schema.props.map((x) => [x.name, x.reverse])));
  }, [p.schema]);

  const toggleTok = (name: string, t: string) =>
    setTok((s) => {
      const cur = s[name] ?? [];
      return { ...s, [name]: cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t] };
    });

  return (
    <>
      <p className="hint">
        {p.caps.intro}
        {p.caps.warnings(p.schema).map((w) => <span key={w}> {w}</span>)}
      </p>
      {!p.schema.props.length && <p className="hint">No properties in the schema yet. Add data first, then manage indexes here.</p>}
      {p.schema.props.map((pr) => {
        const cur = tok[pr.name] ?? pr.indexes;
        const curRev = rev[pr.name] ?? pr.reverse;
        const known = p.caps.indexTokens(pr.type);
        const extra = cur.filter((t) => !known.includes(t));
        const dirty =
          JSON.stringify([...cur].sort()) !== JSON.stringify([...pr.indexes].sort()) || curRev !== pr.reverse;
        const preview = dirty ? p.caps.previewChange(pr, cur, curRev) : null;
        const { label: status, ok } = p.caps.status(pr, cur, curRev);
        return (
          <div key={pr.name} className="stack">
            <div className="layer">
              <span className="pick-name grow">{pr.name}</span>
              <span className="count">{pr.list ? `[${pr.type}]` : pr.type}</span>
              {ok
                ? <span className="count">{status}</span>
                : status && <span className="count" style={{ color: "var(--danger)" }}>{status}</span>}
            </div>
            {known.length > 0 && (
              <div className="chips" role="group" aria-label={`Indexes for ${pr.name}`}>
                {known.map((t) => (
                  <button key={t} type="button" className="chip" aria-pressed={cur.includes(t)} onClick={() => toggleTok(pr.name, t)}>{t}</button>
                ))}
                {extra.map((t) => (
                  <span key={t} className="chip" style={{ cursor: "default" }} title="Kept as-is">{t}</span>
                ))}
              </div>
            )}
            {p.caps.reversible(pr.type) && (
              <label className="check">
                <input
                  type="checkbox"
                  disabled={pr.list === undefined}
                  checked={curRev}
                  onChange={(e) => setRev((s) => ({ ...s, [pr.name]: e.target.checked }))}
                />
                {p.caps.reverseLabel}
              </label>
            )}
            {pr.list === undefined && (pr.type === p.caps.edgeType || p.caps.scalarTypes.includes(pr.type)) && (
              <p className="hint">Shape unknown — left untouched rather than guessed.</p>
            )}
            {dirty && preview && (
              <div className="row">
                <code className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{preview}</code>
                <button type="button" className="btn sm primary" onClick={() => p.onAlter([preview], pr.name)}>Apply</button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
