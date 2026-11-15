/** New-project block: name, create, import. New projects start empty. */
import { useState } from "react";
import type { ProjectsApi } from "../hooks/useProjects";

export function CreateProject(p: { api: ProjectsApi; onNeo4j?: () => void }) {
  const { api } = p;
  const [label, setLabel] = useState("");
  const valid = label.trim().length > 0;
  const create = () => {
    if (!valid || api.busy) return;
    const v = label.trim();
    setLabel("");
    void api.create(v);
  };
  return (
    <section className="pj-create" aria-labelledby="pj-create-h">
      <h2 id="pj-create-h">New project</h2>
      <div className="pj-creategrid">
        <div className="pj-createrow">
          <div className="pj-fieldwrap">
            <label className="pj-label" htmlFor="pj-new-name">Name</label>
            <input
              id="pj-new-name" className="pj-field" value={label}
              placeholder="Field notes" autoComplete="off"
              aria-describedby="pj-new-help"
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); create(); } }}
            />
          </div>
          <button type="button" className="pj-key pj-key--primary" disabled={api.busy || !valid} onClick={create}>
            Create project
          </button>
        </div>
        <p className="pj-help" id="pj-new-help">
          New projects start empty. Already have one? Import a bundle, an exported
          project folder, or a Neo4j graph.
        </p>
        {(p.onNeo4j || (api.importBundle && api.caps.canImportBundle) || (api.importProject && api.caps.canImportProject)) && (
          <div className="pj-inline">
            {p.onNeo4j && (
              <button type="button" className="pj-key" disabled={api.busy} onClick={p.onNeo4j}>
                Import from Neo4j
              </button>
            )}
            {api.importBundle && api.caps.canImportBundle && (
              <button type="button" className="pj-key" disabled={api.busy} onClick={() => void api.importBundle!()}>
                Import bundle
              </button>
            )}
            {api.importProject && api.caps.canImportProject && (
              <button type="button" className="pj-key" disabled={api.busy} onClick={() => void api.importProject!()}>
                Import project
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
