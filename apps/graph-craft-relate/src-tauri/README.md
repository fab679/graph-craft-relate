# src-tauri (graph-craft-relate desktop shell)

Tauri v2 shell around the shipped web bundle. Thin by design: no UI code
here — plugin wiring, the `relate serve` sidecar declaration, and (Slice 5)
the canvas-MCP bridge.

- `tauri.conf.json` — app id `ai.graphcraft.relate`, window, bundle
  (`externalBin: binaries/relate`, `.rl` file association), signed in-place
  updater (public key + Pages feed), CSP, and Omarchy theme detection.
- `tauri.ci.conf.json` — CI-only override that disables updater artifacts
  (release builds sign them with the repo secrets).
- `capabilities/default.json` — least privilege: sidecar spawn/execute
  with enumerated args, native pickers, app-data file scopes, deep links.
- `fetch-binaries.sh` — downloads the pinned Relate release per target
  triple with SHA256 verification into `binaries/` (git-ignored).
- `src/main.rs` — plugin init + single-instance file forwarding.
- `icons/` — generated from `../public/favicon.svg` (`tauri icon`).

```bash
./fetch-binaries.sh   # once per machine (CI runs it before tauri build)
npm run dev:tauri     # webview + hot reload (sidecar wiring lands Slice 2)
npm run build:tauri   # desktop bundle
```

## Platform notes

- **macOS** (Intel + Apple Silicon): `fetch-binaries.sh` maps both
  triples to the pinned `relate-darwin-*` assets; the Relate macOS
  binaries are signed and notarized upstream, so Gatekeeper stays
  quiet. CI builds per-arch `.dmg`/`.app`; Apple signing + notarization
  of *our* bundle and the updater feed are user-owned release secrets
  (Slice 6). Dev prerequisite: Xcode command line tools.
- **Linux incl. Arch**: bundle targets `all`, so releases ship `.deb`,
  `.rpm`, and `.AppImage`; Arch users can use the prepared AUR package
  (`packaging/aur`) or the AppImage. Omarchy users get a Settings option to
  follow the current Omarchy theme/accent. At runtime the
  system must provide webkit2gtk 4.1 (`sudo pacman -S webkit2gtk-4.1`
  on Arch; the `.deb` declares it). Dev prerequisites: Rust stable,
  webkit2gtk 4.1 dev files, `base-devel`-equivalent.
- **Windows**: NSIS + MSI via the same `targets: all`; sidecar asset
  `relate-windows-amd64.exe`.
