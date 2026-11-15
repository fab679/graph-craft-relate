# Privacy

Graph Craft Relate is local-first.

- Projects are folders on your machine. The app does not require a cloud
  account or an account server.
- The app disables the embedded Relate engine's anonymous telemetry for its
  sidecars (`RELATE_TELEMETRY=0`, `DO_NOT_TRACK=1`). You can verify the engine's
  state with `relate telemetry status`.
- The update check contacts the signed update feed and sends the normal HTTP
  request metadata (version/platform). It does not send project data.
- The canvas MCP bridge listens on loopback with a per-run token. Logout
  rotates the token, removes the discovery file, and closes the sidecar.
- Neo4j import sends the credentials you enter only to the local Relate engine
  for that import. The password is not saved in the project, logs, or graph.
- Remote images/map tiles you choose to display are fetched from their hosts;
  those hosts see normal request metadata. Local projects and properties are
  not sent to them.
- Deleting a project deletes its folder; deleting the app does not delete
  projects you created elsewhere. App data lives in the platform app-data
  directory described in the install notes.
- Agent memory is a graph you can inspect, edit, and delete. Do not store
  secrets or sensitive personal data in it.
