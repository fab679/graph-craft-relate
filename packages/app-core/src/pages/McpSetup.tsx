/** Shared agent-setup content: canvas bridge + database MCP copy-paste rows.
 * Used by the Settings route and the Projects-page setup modal (never
 * project-scoped: MCP lives at the app root). */
import { useEffect, useState } from "react";
import type { McpTransport } from "../hooks/useMcpPoller";
import type { GraphStore } from "../store";

function McpCopyRow(p: { label: string; value: string; secret?: boolean }) {
  const [done, setDone] = useState(false);
  const shown = p.secret ? `${p.value.slice(0, 4)}…${p.value.slice(-4)}` : p.value;
  return (
    <div className="pj-copyrow">
      <span className="pj-label">{p.label}</span>
      <div className="pj-copyrow-fields">
        <input
          className="pj-field" readOnly value={shown} title={p.value}
          aria-label={p.label} onFocus={(e) => e.target.select()}
        />
        <button
          type="button" className="pj-key" disabled={done}
          onClick={() => {
            navigator.clipboard?.writeText(p.value).then(
              () => { setDone(true); setTimeout(() => setDone(false), 1500); },
              () => {},
            );
          }}
        >
          {done ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export function McpSetup(p: { transport?: McpTransport; store: GraphStore }) {
  const [bridge, setBridge] = useState<{ port: number; token: string } | null>(null);
  const [bridgeErr, setBridgeErr] = useState("");
  useEffect(() => {
    if (!p.transport) return;
    let live = true;
    p.transport.info().then(
      (i) => { if (live) setBridge(i); },
      (e) => { if (live) setBridgeErr(e instanceof Error ? e.message : String(e)); },
    );
    return () => { live = false; };
  }, [p.transport]);

  const db = p.store.dbMcpInfo?.() ?? null;
  const stdioCmd = "npx -y -p graph-craft-relate-skills graph-craft-canvas-mcp --app-id ai.graphcraft.relate";
  return (
    <div className="pj-creategrid">
      <h3 className="pj-sub">Canvas MCP (what you see)</h3>
      {!p.transport && <p className="pj-help">Canvas agent control needs the desktop app. In the browser, agents drive the page through the built-in bridge (see MCP.md).</p>}
      {p.transport && !bridge && !bridgeErr && <p className="pj-help">Waiting for the bridge…</p>}
      {p.transport && bridgeErr && <p className="pj-help" data-tone="error">Bridge unavailable: {bridgeErr}</p>}
      {p.transport && bridge && (
        <>
          <McpCopyRow label="Bridge" value={`http://127.0.0.1:${bridge.port}`} />
          <McpCopyRow label="Token" value={bridge.token} secret />
          <McpCopyRow label="Run" value={stdioCmd} />
          <p className="pj-help">Paste the Run line into your agent host (Claude Code, Cursor, Codex, Windsurf) as a stdio MCP server. The agent sees which board you are on (projects, canvas, data), and on canvas it shares selection, viewport and dirty state with you.</p>
        </>
      )}
      <h3 className="pj-sub">Database MCP (the graph)</h3>
      {!db && <p className="pj-help">Database agent tools appear for desktop sidecar projects. Shared servers expose their own MCP port (see the agent setup guide).</p>}
      {db && (
        <>
          <McpCopyRow label="Endpoint" value={db.url} />
          <McpCopyRow label="User" value={db.user} />
          <McpCopyRow label="Token" value={db.pass} secret />
          {db.expiresAt && (
            <p className="pj-help">Token expires {new Date(db.expiresAt).toLocaleDateString()}. Logging out revokes it at once.</p>
          )}
          <p className="pj-help">Relate native tools: read_cypher (auto-approvable), write_cypher (gated), get_schema. Install the skill bundle once: relate skill install.</p>
        </>
      )}
    </div>
  );
}
