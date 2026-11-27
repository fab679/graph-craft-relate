# Release

Relate ships from its own **private** source repository. Binaries and the
signed updater manifest can be published to a public release channel; the
source stays private.

## One-time setup

### 1. Updater keypair

```bash
cd apps/graph-craft-relate
pnpm exec tauri signer generate -w ~/.config/graph-craft/relate-updater.key
# Public key: ~/.config/graph-craft/relate-updater.key.pub
```

Put the **public** key in `src-tauri/tauri.conf.json` under
`plugins.updater.pubkey`. Never commit the private key.

GitHub repository secrets:

| Secret | Value |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | contents of `relate-updater.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | the key password |
| `NPM_TOKEN` | npm automation token for `graph-craft-relate-skills` |

### 2. Release channel

The default endpoint is:

```
https://fab679.github.io/graph-craft-relate/updates/latest.json
```

For production, choose one:

- **Public releases repository** (recommended): private source repo builds;
  a public `graph-craft-relate-releases` repo holds signed installers and
  `latest.json`. The workflow needs a token with access to that repo.
- **Object storage/CDN** (S3, R2, Cloudflare): upload signed artifacts and
  `latest.json`; use an HTTPS endpoint.
- **GitHub Pages**: fine for small beta bundles; respect Pages size limits and
  keep the manifest public. Pages rejects files over 100 MB, so the Linux
  AppImage is attached to a release on the public Pages repository and
  `updates/latest.json` points at that release asset. The manifest itself is
  small and lives on Pages.

Never put a GitHub token in the app to read private release assets.

### 3. Code signing

| OS | Required for production |
|---|---|
| macOS | Developer ID certificate + notarization (`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD`) |
| Windows | Code-signing certificate (`WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD`) or Azure Trusted Signing |
| Linux | Optional; AppImage/deb/rpm checksums and updater signature |

Beta builds can be unsigned, but macOS Gatekeeper and Windows SmartScreen will
warn. Document the override in the install notes.

## Versioning

- App version: `apps/graph-craft-relate/src-tauri/tauri.conf.json` and
  `apps/graph-craft-relate/package.json`.
- Skills package: `packages/skills-relate/package.json`.
- Tag: `v<version>` (e.g. `v0.1.0`).
- Update `CHANGELOG.md` before tagging.

## Build locally

```bash
cd apps/graph-craft-relate
./src-tauri/fetch-binaries.sh          # pinned Relate sidecar
pnpm install
pnpm exec tauri build                   # bundles for the host OS
```

With signing:

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.config/graph-craft/relate-updater.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="…"
pnpm exec tauri build
```

## CI release workflow

`.github/workflows/release.yml`:

- matrix: Linux x86_64, Linux aarch64, macOS x86_64, macOS aarch64, Windows x64
- fetches the pinned sidecar per target
- builds with `--bundles` appropriate to the OS
- signs updater artifacts
- uploads installers and `latest.json`
- keeps a draft GitHub Release for review

The workflow is intentionally a template for the release channel. If you use a
public releases repo or object storage, add the upload step and point
`plugins.updater.endpoints` at that public manifest.

## Skills package

```bash
./scripts/publish-skills.sh --dry-run   # inspect tarball
./scripts/publish-skills.sh             # requires npm login
```

Or tag `relate-skills-v0.1.0`; `.github/workflows/publish-skills.yml` publishes
with `NPM_TOKEN`.

## Publish the signed feed

The release workflow leaves a draft release with installers and `latest.json`.
To serve it from the public Pages channel:

```bash
gh release download v0.1.0 -R fab679/graph-craft-relate -D ./release-assets
node scripts/stage-update.mjs \
  --site ../graph-craft-relate-site/graph-craft-relate \
  --release ./release-assets \
  --base-url https://fab679.github.io/graph-craft-relate/updates
cd ../graph-craft-relate-site
git add graph-craft-relate/updates
git commit -m "Release v0.1.0"
git push
```

`stage-update.mjs` copies installers/signatures and rewrites every manifest URL
to the public Pages base. Review the diff before pushing. For production
volume, use a public releases repo or object storage instead of Pages; the
manifest contract is the same.

## Verify before announcing

- [ ] Clean install on Linux AppImage, Debian, Fedora, Arch, macOS, Windows.
- [ ] `SHA256SUMS` matches every uploaded artifact.
- [ ] Updater manifest has all platform keys and public URLs.
- [ ] Previous version updates in place and restarts.
- [ ] `.deb`/`.rpm` install/remove cleanly.
- [ ] `latest.json` signature verifies against the public key.
- [ ] `graph-craft-relate-skills` packs and installs from npm.
- [ ] The GitHub Pages install page matches the release asset names.
- [ ] No private key, token, `.env`, or personal data in the repo.

## Cross-build a Windows installer from Linux

Tauri can produce a Windows NSIS installer from Linux (the macOS and Windows
GitHub runners remain the normal path):

```bash
rustup target add x86_64-w64-mingw32 2>/dev/null || true
rustup target add x86_64-pc-windows-msvc
cargo install --locked cargo-xwin

# GTK/WebView are not needed for Windows; LLVM + NSIS are.
# On Arch, extract the Debian nsis/nsis-common packages if nsis is unavailable:
#   ar x nsis_3.11-1_amd64.deb && tar -xf data.tar.xz -C ~/.local/nsis
#   ar x nsis-common_3.11-1_all.deb && tar -xf data.tar.xz -C ~/.local/nsis
# Put ~/.local/bin first so the makensis wrapper (which exports NSISDIR)
# is used instead of the Debian binary's /usr/share/nsis default.
export PATH="$HOME/.local/bin:$HOME/.local/nsis/usr/bin:$PATH"
export NSISDIR="$HOME/.local/nsis/usr/share/nsis"
export XWIN_CACHE_DIR="$HOME/.cache/xwin"

# lld-link is rust-lld under another name
ln -sfn ~/.rustup/toolchains/stable-x86_64-unknown-linux-gnu/lib/rustlib/x86_64-unknown-linux-gnu/bin/rust-lld ~/.local/bin/lld-link

cd apps/graph-craft-relate
TARGET_TRIPLE=x86_64-pc-windows-msvc ./src-tauri/fetch-binaries.sh
pnpm exec tauri build --runner cargo-xwin \
  --target x86_64-pc-windows-msvc --bundles nsis
```

Output: `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`.
The installer is unsigned unless a Windows code-signing certificate is
configured; SmartScreen will warn on first run.

## Build a macOS bundle

macOS bundles must be built on macOS (cross-compiling and notarization are not
supported from Linux). The GitHub Actions matrix builds both architectures on
macOS runners; the same steps work locally:

```bash
xcode-select --install           # Xcode Command Line Tools
pnpm install

cd apps/graph-craft-relate
./src-tauri/fetch-binaries.sh    # aarch64 on Apple Silicon, x86_64 on Intel
pnpm exec tauri build --bundles app,dmg
```

Output: `src-tauri/target/release/bundle/dmg/` and `.../macos/`.

- Apple Silicon: run on an arm64 Mac (or add the
  `aarch64-apple-darwin` target and pass `--target`).
- Intel: run on an Intel Mac, or add `x86_64-apple-darwin` and pass
  `--target`.
- Unsigned beta builds trigger Gatekeeper; users right-click → **Open**, or
  remove quarantine after verifying the checksum:
  `xattr -dr com.apple.quarantine "/Applications/Graph Craft Relate.app"`.
- Production builds need the Developer ID + notarization variables listed in
  the signing table above (`APPLE_CERTIFICATE`, `APPLE_ID`,
  `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD`).
