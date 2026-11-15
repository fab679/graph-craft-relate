/** Neo4j import portal: copy a Query API subgraph into a new Relate project. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Neo4jImportResult, ProjectStore } from "../store";
import { redactPaths } from "../lib/redact";

const ALL_QUERY = "MATCH (n) RETURN n;\nMATCH ()-[r]->() RETURN r";

export function Neo4jImportModal(p: {
  projects: ProjectStore;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const [label, setLabel] = useState("Neo4j import");
  const [uri, setUri] = useState("neo4j://localhost:7687");
  const [username, setUsername] = useState("neo4j");
  const [password, setPassword] = useState("");
  const [database, setDatabase] = useState("neo4j");
  const [query, setQuery] = useState(ALL_QUERY);
  const [allowPlaintext, setAllowPlaintext] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Neo4jImportResult | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const { onClose } = p;

  useEffect(() => {
    if (!result) first.current?.focus();
  }, [result]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const close = () => {
    if (!busy) onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const projects = p.projects;
    const importFn = projects.neo4jImport;
    if (!importFn) {
      setError("Neo4j import is not available in this build.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      // Call through the store: the method uses `this.desktop` and friends.
      const r = await importFn.call(projects, {
        label, uri, username, password, database, query, allowPlaintext,
      });
      setResult(r);
      setPassword("");
    } catch (err) {
      setError(redactPaths(err instanceof Error ? err.message : "Neo4j import failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="pj-modal-backdrop"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div
        className="pj-modal pj-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pj-neo4j-h"
        aria-describedby="pj-neo4j-lead"
      >
        <div className="pj-modal-head">
          <h2 id="pj-neo4j-h">Import from Neo4j</h2>
          <button type="button" className="pj-key" onClick={close} disabled={busy}>Close</button>
        </div>

        {result ? (
          <div className="pj-success">
            <p id="pj-neo4j-lead" className="pj-help">
              Imported <strong>{result.project.label}</strong> into a new project.
            </p>
            <p className="pj-count" aria-live="polite">
              {result.nodes} {result.nodes === 1 ? "node" : "nodes"} · {result.rels}{" "}
              {result.rels === 1 ? "relationship" : "relationships"}
            </p>
            {result.summary && <pre className="pj-pull-log">{redactPaths(result.summary)}</pre>}
            <p className="pj-note">
              Open the project to inspect the graph. Use the empty-state sample or
              search to display a first scene.
            </p>
            <div className="pj-actions">
              <button
                type="button" className="pj-key"
                onClick={() => { setResult(null); setPassword(""); }}
              >
                Import another
              </button>
              <button
                type="button" className="pj-key pj-key--primary" autoFocus
                onClick={() => p.onOpen(result.project.id)}
              >
                Open project
              </button>
            </div>
          </div>
        ) : (
          <form className="pj-form" onSubmit={submit} aria-busy={busy}>
            <p id="pj-neo4j-lead" className="pj-help">
              Copy a Neo4j graph into a new Relate project. Bolt URIs on port
              7687 and Aura’s neo4j+s:// are accepted and mapped to Neo4j’s
              HTTP Query API v2; existing projects are never changed.
            </p>

            <div className="pj-fieldwrap">
              <label className="pj-label" htmlFor="pj-neo4j-label">Project name</label>
              <input
                ref={first} id="pj-neo4j-label" className="pj-field" value={label}
                onChange={(e) => setLabel(e.target.value)} autoComplete="off"
                disabled={busy}
              />
              <p className="pj-help">
                Next you choose where this new <strong>Relate</strong> project lives
                on this computer — not your Neo4j install/data folder.
              </p>
            </div>

            <div className="pj-grid2">
              <div className="pj-fieldwrap">
                <label className="pj-label" htmlFor="pj-neo4j-uri">Neo4j URI (Bolt or HTTP)</label>
                <input
                  id="pj-neo4j-uri" className="pj-field" value={uri}
                  onChange={(e) => setUri(e.target.value)} autoComplete="off"
                  spellCheck={false} inputMode="url" placeholder="neo4j://localhost:7687"
                  disabled={busy} aria-describedby="pj-neo4j-uri-help"
                />
                <p className="pj-help" id="pj-neo4j-uri-help">
                  Aura: <code>neo4j+s://…</code> · standard Bolt:
                  <code>neo4j://host:7687</code> or <code>bolt://host:7687</code>
                  (maps to HTTP 7474). Other Bolt ports need the explicit
                  <code>http(s)</code> Query API URI.
                </p>
              </div>
              <div className="pj-fieldwrap">
                <label className="pj-label" htmlFor="pj-neo4j-db">Database</label>
                <input
                  id="pj-neo4j-db" className="pj-field" value={database}
                  onChange={(e) => setDatabase(e.target.value)} autoComplete="off"
                  spellCheck={false} placeholder="neo4j" disabled={busy}
                />
                <p className="pj-help">Leave blank for the server default.</p>
              </div>
            </div>

            <div className="pj-grid2">
              <div className="pj-fieldwrap">
                <label className="pj-label" htmlFor="pj-neo4j-user">Username</label>
                <input
                  id="pj-neo4j-user" className="pj-field" value={username}
                  onChange={(e) => setUsername(e.target.value)} autoComplete="username"
                  spellCheck={false} disabled={busy}
                />
              </div>
              <div className="pj-fieldwrap">
                <label className="pj-label" htmlFor="pj-neo4j-pass">Password</label>
                <input
                  id="pj-neo4j-pass" className="pj-field" type="password" value={password}
                  onChange={(e) => setPassword(e.target.value)} autoComplete="off"
                  spellCheck={false} disabled={busy} aria-describedby="pj-neo4j-security"
                />
              </div>
            </div>

            <div className="pj-fieldwrap">
              <label className="pj-label" htmlFor="pj-neo4j-query">Cypher query</label>
              <textarea
                id="pj-neo4j-query" className="pj-field pj-textarea" value={query}
                onChange={(e) => setQuery(e.target.value)} rows={6} spellCheck={false}
                autoCapitalize="off" disabled={busy} aria-describedby="pj-neo4j-query-help"
              />
              <p className="pj-help" id="pj-neo4j-query-help">
                Every statement must RETURN graph elements (nodes, relationships, or paths).
                Separate statements with <code>;</code>. The default copies all nodes and relationships.
              </p>
            </div>

            <label className="pj-check">
              <input
                type="checkbox" checked={allowPlaintext} disabled={busy}
                onChange={(e) => setAllowPlaintext(e.target.checked)}
              />
              <span>
                Allow plaintext HTTP to a non-loopback host{" "}
                <span className="pj-help">
                  (insecure — also needed for neo4j:// / bolt:// on 7687 to a
                  remote host)
                </span>
              </span>
            </label>

            <p className="pj-note" id="pj-neo4j-security">
              Credentials are used once by the local Relate engine and are not saved.
              Prefer HTTPS and a read-only Neo4j user. A new project folder is created
              for the import.
            </p>

            {error && <p className="pj-help" data-tone="error" role="alert">{error}</p>}
            {busy && (
              <p className="pj-help" role="status">
                Importing… Large graphs can take a while. Keep the app open.
              </p>
            )}

            <div className="pj-actions">
              <button type="button" className="pj-key" onClick={close} disabled={busy}>Cancel</button>
              <button
                type="submit" className="pj-key pj-key--primary"
                disabled={busy || !label.trim() || !uri.trim() || !username.trim() || !password || !query.trim()}
              >
                {busy ? "Importing…" : "Choose local folder and import"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
