# Updates

Graph Craft Relate uses Tauri's signed updater. Updates are **in place**; the
user is never asked to redownload the app manually.

## Behavior

- On launch (after a short delay) and every six hours, the desktop shell checks
  the signed feed.
- If a newer version exists, a non-blocking card shows the version/notes.
- **Install & restart** downloads, verifies the signature, installs, and then
  offers **Restart now**.
- The app never restarts without the user's action.
- Auto-check failures are silent (offline, feed not published yet); a manual
  retry is available from the card when an update was found.

## Supported installs

| Install | Updater |
|---|---|
| Linux AppImage | In-place |
| macOS `.dmg`/`.app` | In-place |
| Windows NSIS/MSI | In-place |
| `.deb` / `.rpm` | Package manager (not the in-app updater) |
| AUR | Package manager |
| Nix/AppImage | Replace AppImage; updater works |

## Feed

The app reads:

```
https://fab679.github.io/graph-craft-relate/updates/latest.json
```

The manifest is Tauri's standard updater JSON:

```json
{
  "version": "0.1.0",
  "notes": "Release notes",
  "pub_date": "2026-11-15T00:00:00Z",
  "platforms": {
    "linux-x86_64": { "signature": "…", "url": "https://…/Graph-Craft-Relate_0.1.0_amd64.AppImage" },
    "linux-aarch64": { "signature": "…", "url": "…" },
    "darwin-x86_64": { "signature": "…", "url": "…" },
    "darwin-aarch64": { "signature": "…", "url": "…" },
    "windows-x86_64": { "signature": "…", "url": "…" }
  }
}
```

The URL must be publicly readable by the app. A private source repository can
publish binaries to a public release channel (a separate releases repository,
GitHub Pages, S3/R2, or a signed CDN). Never embed a GitHub token in the app.

## Signing

- The public key is in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`).
- The private key is **never** committed. Release CI reads
  `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` from
  repository secrets.
- `bundle.createUpdaterArtifacts: true` makes the build produce `.sig` files.
- The updater refuses an unsigned or mismatched artifact.

## Release procedure

1. Bump `version` in `apps/graph-craft-relate/src-tauri/tauri.conf.json`,
   `apps/graph-craft-relate/package.json`, and
   `packages/skills-relate/package.json`.
2. Update `CHANGELOG.md`.
3. Push a `v*` tag. The release workflow builds each platform, signs artifacts,
   uploads them, and publishes the updater manifest.
4. Verify `latest.json` has every platform key and that each URL is public.
5. Deploy the updated `site/updates/latest.json` to Pages (the workflow can do
   this; keep the site artifact and the release in sync).
6. Install the previous version on a clean machine and confirm the update card,
   signature verification, and restart.

## Rollback

- Keep the previous signed artifacts and manifest; re-publish the older
  `latest.json` with a **higher** version only if the old build was re-versioned.
- For a broken release, publish a fixed higher version. Do not try to downgrade
  in place; Tauri only updates to a newer version.
- `.deb`/`.rpm`/AUR rollback is a package-manager operation.

## Security notes

- The updater endpoint must be HTTPS in production.
- Keep the signing key offline/CI-only; rotate it with a new app release and a
  new public key if compromised.
- Verify checksums/signatures in managed deployments; do not disable
  verification.
- A public update channel does not expose source code; keep the source repo
  private and publish only built artifacts and manifests.
