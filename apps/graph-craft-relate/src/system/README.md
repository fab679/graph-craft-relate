# system/

Hidden embedded system database + local accounts. Never user-visible,
never served over MCP.

- `db.ts` — `SystemDb` over any `CypherRunner`: users, sessions, agent
  tokens, project registry, flags, meta (MERGE-based, no DDL).
- `session.ts` — login session: create/login/logout, 30-day sessions,
  per-user agent tokens (30-day expiry), prune-on-start.
- `current.ts` — active-session holder; sidecar DB credential source.
- `crypto.ts` — PBKDF2 passwords, random tokens, digests (no deps).

Desktop runs it through one-shot `relate query` calls against
`<app-data>/system`; web uses an OPFS worker store. Passwords are
PBKDF2 hashes (one-way); agent tokens are retrievable by design (local
file, user-private) so the Agents panel and the bridge stay in sync.
