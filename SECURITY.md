# Security

## Reporting

Please report vulnerabilities privately through GitHub's **Security → Report a
vulnerability** flow on the private repository. Do not open a public issue and
do not include credentials, tokens, or personal data in a report.

## Supported versions

Only the latest release is supported during the private beta. Security fixes
ship as signed in-place updates.

## Boundaries

- The canvas MCP bridge is loopback-only and Bearer-token protected.
- The Relate database MCP is login-bound; logout revokes the token and closes
  the sidecar.
- Destructive operations require exact labels/names or explicit confirmation.
- Project ids are registry-validated; arbitrary paths are not openable or
  deletable through MCP.
- Neo4j import credentials are passed to the local engine for one run and are
  not persisted. Prefer an owner-only env file over a password in tool
  arguments.
- The app disables Relate's anonymous telemetry for its sidecars
  (`RELATE_TELEMETRY=0`, `DO_NOT_TRACK=1`).
- Updates are signed; the private signing key never ships in the app.

## Secrets

Never commit `.env`, private keys, tokens, database passwords, or personal data.
Release CI reads signing keys from repository secrets. The updater public key is
public by design.
