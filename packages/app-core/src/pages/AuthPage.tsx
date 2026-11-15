/** Local account gate: create an account or log in (Cobalt page register). */
import { useState } from "react";
import type { AuthApi } from "../auth/auth";

export function AuthPage(p: { api: AuthApi; onDone: () => void; firstRun: boolean }) {
  const [mode, setMode] = useState<"login" | "create">(p.firstRun ? "create" : "login");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (mode === "create" && password !== confirm) {
      setMsg("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setMsg(mode === "create" ? "Creating your account…" : "Logging in…");
    try {
      if (mode === "create") await p.api.createAccount(name.trim(), password);
      else await p.api.login(name.trim(), password);
      p.onDone();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  const valid = name.trim().length > 0 && password.length > 0
    && (mode === "login" || confirm.length > 0);

  return (
    <div className="projects-page">
      <div className="pj-wrap pj-auth">
        <header className="pj-topbar">
          <span className="pj-wordmark">Graph Craft Relate</span>
        </header>
        <div className="pj-head">
          <h1>{mode === "create" ? "Create your account" : "Welcome back"}</h1>
          <p className="pj-lead">
            {mode === "create"
              ? "One local account keeps your projects, sessions, and agent tokens on this machine."
              : "Log in to open your projects."}
          </p>
        </div>
        <div className="pj-creategrid">
          <div className="pj-fieldwrap">
            <label className="pj-label" htmlFor="pj-auth-name">Name</label>
            <input
              id="pj-auth-name" className="pj-field" value={name}
              placeholder="Ada" autoComplete="username"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
            />
          </div>
          <div className="pj-fieldwrap">
            <label className="pj-label" htmlFor="pj-auth-pass">Password</label>
            <input
              id="pj-auth-pass" className="pj-field" type="password" value={password}
              placeholder={mode === "create" ? "At least 8 characters" : "Your password"}
              autoComplete={mode === "create" ? "new-password" : "current-password"}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
            />
          </div>
          {mode === "create" && (
            <div className="pj-fieldwrap">
              <label className="pj-label" htmlFor="pj-auth-confirm">Repeat password</label>
              <input
                id="pj-auth-confirm" className="pj-field" type="password" value={confirm}
                autoComplete="new-password"
                onChange={(e) => setConfirm(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
              />
            </div>
          )}
          <div>
            <button type="button" className="pj-key pj-key--primary" disabled={busy || !valid} onClick={() => void submit()}>
              {mode === "create" ? "Create account" : "Log in"}
            </button>
          </div>
          <p className="pj-help" role={msg ? "status" : undefined}>{msg || " "}</p>
          <p className="pj-help">
            {mode === "create" ? (
              <>Have an account already? <button type="button" className="pj-link" onClick={() => { setMode("login"); setMsg(""); }}>Log in</button></>
            ) : (
              <>New here? <button type="button" className="pj-link" onClick={() => { setMode("create"); setMsg(""); }}>Create an account</button></>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
