export function SettingsPanel(p: {
  username?: string;
  onLogout?: () => void;
  endpoint: string;
  setEndpoint: (s: string) => void;
  onSaveEndpoint: () => void;
  targetTitle: string;
  targetHint: string;
  statusLines?: string[];
  limit: number;
  setLimit: (n: number) => void;
  per: number;
  setPer: (n: number) => void;
  themeChoice: string;
  nextTheme: string;
  cycleTheme: () => void;
  accent: string;
  nextAccent: string;
  cycleAccent: () => void;
}) {
  const opfsMatch = p.endpoint.trim().match(/^opfs:([A-Za-z0-9_-]{1,64})$/);
  const projectName = opfsMatch?.[1] || "";
  const setProject = (name: string) => {
    const safe = name.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "graph";
    p.setEndpoint(`opfs:${safe}`);
  };
  return (
    <>
      {p.username && (
        <>
          <h3 className="sub">Account</h3>
          <div className="row">
            <small>Signed in as {p.username}</small>
            {p.onLogout && <button className="btn" onClick={p.onLogout}>Log out</button>}
          </div>
        </>
      )}
      <h3 className="sub">Theme</h3>
      <div className="row">
        <button className="btn" onClick={p.cycleTheme}>Theme: {p.themeChoice} → {p.nextTheme}</button>
        <button className="btn" onClick={p.cycleAccent}>Accent: {p.accent} → {p.nextAccent}</button>
      </div>
      <h3 className="sub">{p.targetTitle}</h3>
      <input className="field" aria-label={p.targetTitle} value={p.endpoint} onChange={(e) => p.setEndpoint(e.target.value)} />
      <p className="hint">{p.targetHint}</p>
      {p.endpoint.trim().startsWith("opfs:") && (
        <div className="stack" style={{ marginTop: 6 }}>
          <small>OPFS project (create/switch)</small>
          <div className="row">
            <input className="field" aria-label="OPFS project name" value={projectName} placeholder="project-name"
              onChange={(e) => setProject(e.target.value)} />
            <button className="btn" onClick={p.onSaveEndpoint} disabled={!projectName}>Open</button>
          </div>
          <p className="hint">Durable browser projects (`opfs:&lt;name&gt;`). Duplicate/share via perspective/data export & import.</p>
        </div>
      )}
      <div className="row"><button className="btn primary" onClick={p.onSaveEndpoint}>Save &amp; reload</button></div>
      {!!p.statusLines?.length && (
        <div className="stack" style={{ marginTop: 6 }}>
          {p.statusLines.map((s) => <p className="hint" key={s}>{s}</p>)}
        </div>
      )}
      <h3 className="sub">Search result limit</h3>
      <input className="field" type="number" min={1} max={10000} aria-label="Search result limit" value={p.limit} onChange={(e) => p.setLimit(Math.max(1, +e.target.value || 1))} />
      <h3 className="sub">Neighbours per relationship (expand)</h3>
      <input className="field" type="number" min={1} max={200} aria-label="Neighbours per relationship" value={p.per} onChange={(e) => p.setPer(Math.max(1, +e.target.value || 1))} />
    </>
  );
}
