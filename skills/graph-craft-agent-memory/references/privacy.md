# Memory privacy and consent

## Ask first

Ask before storing:

- personal identifiers (name, contact, location, accounts),
- health, finances, legal, family, or relationship information,
- private preferences or opinions,
- anything the user marks confidential.

State what you will store, where (project), and why. If the user declines,
do not store it; use it only in the current session if appropriate.

## Never store

- Passwords, API keys, tokens, private keys, session cookies.
- Full private documents or transcripts.
- Customer/user data without explicit authorization.
- Sensitive inferred attributes (health, ethnicity, politics, religion,
  sexual orientation) unless explicitly provided for a task.

If the user shares a secret, redact it and say you did not store it.

## Sensitivity levels

- `public`: safe to mention anywhere.
- `internal`: project/team context; summarize.
- `private`: personal; only use when relevant; summarize, don't quote.
- `secret`: never store; redact.

## User control

- The memory graph is visible; the user can inspect, edit, and delete nodes.
- Honor deletion immediately; don't resurrect from caches.
- Honor `expiresAt`/retention; purge stale memories with approval.
- Provide a way to see what is remembered: `navigate` to the memory project,
  `open_perspective("Memory — overview")`, `open_inspector`.

## Scoping

- Use separate projects for personal, team, and project memory.
- Use `scope`/`sensitivity` props to mark usage.
- Don't mix memory with architecture/datasets; separate graphs prevent leaks.
