# Install Graph Craft Relate

Graph Craft Relate is a desktop app. The webview is the same canvas as the
development build; the Relate database and projects live on your machine.

**Build from source is the primary path.** Prebuilt installers are attached to a
release only when the release pipeline is available; if a download is missing,
follow [`README.md`](../README.md#setup-and-run) or
[`INSTALL_PROMPT.md`](../INSTALL_PROMPT.md) to build with
`pnpm install && ./src-tauri/fetch-binaries.sh && pnpm build:tauri`.

## Downloads

| Platform | Bundle | Notes |
|---|---|---|
| Linux x86_64 | `.AppImage`, `.deb`, `.rpm` | AppImage auto-updates; deb/rpm use your package manager |
| Linux aarch64 | `.AppImage`, `.deb`, `.rpm` | ARM servers/laptops; Relate sidecar is `relate-linux-arm64` |
| macOS Apple Silicon | `.dmg` (`aarch64`) | Signed/notarized production builds; beta may need right-click Open |
| macOS Intel | `.dmg` (`x86_64`) | Same |
| Windows x64 | `.exe` (NSIS), `.msi` | WebView2 bootstrapper; code-signed production builds |
| Arch Linux | AUR `graph-craft-relate-bin` | The reference environment; AppImage fallback |

The bundle a given beta attaches depends on which runners built it. The
v0.1.10 beta attaches Linux x86_64 and Windows x64 bundles; macOS `.dmg`
bundles come from the macOS runners (see `docs/release.md`) and may be absent
from a specific beta — build from source on macOS in that case.

Every release also ships `SHA256SUMS` and updater signatures. Verify before
installing:

```bash
sha256sum -c SHA256SUMS --ignore-missing
# macOS
shasum -a 256 -c SHA256SUMS --ignore-missing
# Windows PowerShell
Get-FileHash .\Graph-Craft-Relate_*.exe -Algorithm SHA256
```

## Linux

### AppImage — most distributions

AppImage is the portable bundle. It needs FUSE 2; if FUSE is unavailable, use
`--appimage-extract-and-run`.

```bash
chmod +x Graph-Craft-Relate_*.AppImage
./Graph-Craft-Relate_*.AppImage
```

Install FUSE 2 if the AppImage refuses to start:

| Distro | Command |
|---|---|
| Arch / Manjaro | `sudo pacman -S fuse2` |
| Debian / Ubuntu | `sudo apt install libfuse2` |
| Fedora | `sudo dnf install fuse-libs` |
| openSUSE | `sudo zypper install fuse2` |

No FUSE? Extract and run:

```bash
./Graph-Craft-Relate_*.AppImage --appimage-extract-and-run
```

Optional desktop integration: install AppImageLauncher or create a `.desktop`
entry pointing at the AppImage.

### Debian / Ubuntu

```bash
sudo apt install ./graph-craft-relate_*_amd64.deb
```

Runtime dependencies: `libwebkit2gtk-4.1-0`, `libgtk-3-0`,
`libayatana-appindicator3-1`, `librsvg2-2`. On releases older than Ubuntu
22.04, use the AppImage. Remove with `sudo apt remove graph-craft-relate`.
Updates: `sudo apt update && sudo apt upgrade` (the app's in-place updater is
for AppImage/macOS/Windows).

### Fedora / RHEL-family

```bash
sudo dnf install ./graph-craft-relate-*.x86_64.rpm
```

Dependencies: `webkit2gtk4.1`, `gtk3`, `libappindicator-gtk3`, `librsvg2`.
Fedora Silverblue/Kinoite: use the AppImage or a Distrobox container; do not
layer WebKit unless you accept the update coupling.

### openSUSE

```bash
sudo zypper install ./graph-craft-relate-*.x86_64.rpm
```

Dependencies: `webkit2gtk4.1`, `gtk3`, `libappindicator3-1`, `librsvg2`.

### Arch Linux / Manjaro / EndeavourOS

Arch is the reference environment for the current desktop shell.

**AUR (binary):**

```bash
yay -S graph-craft-relate-bin
# or
paru -S graph-craft-relate-bin
```

The AUR package is prepared in `packaging/aur`; publish the AppImages to a
public release channel before submitting it. If it is not yet in the AUR, use
the AppImage until the package is published. The AUR package installs the AppImage under `/opt/graph-craft-relate`, a
`/usr/bin/graph-craft-relate` launcher, a desktop entry, and the icon. It
depends on `webkit2gtk-4.1`, `gtk3`, `libappindicator`, `librsvg`, and
`fuse2`.

**Build from source:**

```bash
sudo pacman -S --needed base-devel webkit2gtk-4.1 gtk3 \
  libappindicator librsvg patchelf openssl
git clone https://github.com/fab679/graph-craft-relate.git
cd graph-craft-relate
pnpm install
cd apps/graph-craft-relate
./src-tauri/fetch-binaries.sh
pnpm exec tauri build
```

**Arch notes:**

- **Omarchy:** the app detects Omarchy and shows **Settings → Omarchy → Follow
  the Omarchy theme and accent**. It reads the current theme's `colors.toml`
  and applies the mode/accent live; the option is hidden on non-Omarchy
  desktops. See [`omarchy.md`](omarchy.md).
- Wayland is native. If the canvas is blank on a particular GPU/driver, try
  `WEBKIT_DISABLE_COMPOSITING_MODE=1 graph-craft-relate`. For an X11 fallback,
  `GDK_BACKEND=x11 graph-craft-relate`.
- `fuse2` is only needed for the AppImage; the AUR launcher can extract the
  AppImage on first run if FUSE is unavailable.
- Arch ARM (ALARM) is not covered by the x86_64 AUR package. Build the
  `aarch64-unknown-linux-gnu` bundle from source with the same dependencies.
- Remove: `yay -Rns graph-craft-relate-bin` (or `sudo pacman -Rns`).
  Project data is **not** removed; delete project folders explicitly.

### NixOS

The AppImage runs through `appimage-run`:

```bash
nix-shell -p appimage-run
appimage-run ./Graph-Craft-Relate_*.AppImage
```

A native flake is planned. Until then, use the AppImage or a Distrobox
container with Arch/Debian. Do not mix the app's bundled WebKit expectations
with a mismatched system WebKit.

### Alpine / musl

Tauri/WebKitGTK does not ship a native musl bundle. The AppImage will not run
natively. Use a glibc Distrobox (Arch or Debian) or a Flatpak when published.
This is a platform limitation, not a missing flag.

### ARM64 Linux

Use the `aarch64` `.AppImage`/`.deb`/`.rpm`. The Relate sidecar is pinned as
`relate-linux-arm64`; a missing sidecar is a hard startup error. On Arch ARM,
build from source. On Raspberry Pi OS 64-bit, use the Debian ARM64 `.deb` if
your WebKitGTK is 4.1 or newer; otherwise use the AppImage.

## macOS

1. Open the `.dmg`.
2. Drag **Graph Craft Relate** into **Applications**.
3. Launch it.

Production builds are signed with a Developer ID and notarized. Beta builds
may be unnotarized: right-click the app → **Open** the first time. If macOS
still quarantines a beta build, `xattr -dr com.apple.quarantine
"/Applications/Graph Craft Relate.app"` is the explicit override; only do this
for a build whose checksum/signature you verified.

- Apple Silicon uses the `aarch64` build; Intel uses `x86_64`.
- Updates install in place and prompt before restart.
- Uninstall: move the app to Trash. Data lives in
  `~/Library/Application Support/ai.graphcraft.relate`; remove it separately if
  you want a clean reset.

## Windows

1. Run `Graph-Craft-Relate_*_x64-setup.exe` (NSIS) or the `.msi`.
2. The installer bootstraps WebView2 if it is missing.
3. Launch from the Start menu.

- Production builds are code-signed. Beta builds may show SmartScreen:
  **More info → Run anyway** only after verifying the checksum.
- The NSIS installer is per-user by default; the MSI can be deployed per-machine
  by an administrator.
- Updates install in place and prompt before restart.
- Uninstall from Settings → Apps. Data lives in
  `%APPDATA%\ai.graphcraft.relate`; remove it separately for a clean reset.
- Windows on ARM64: use the x64 build under Windows emulation; a native
  `aarch64-pc-windows-msvc` bundle is not shipped yet.

## Updates

| Install | Update path |
|---|---|
| AppImage | Signed in-place updater; restart prompt |
| macOS | Signed in-place updater; restart prompt |
| Windows NSIS/MSI | Signed in-place updater; restart prompt |
| `.deb` / `.rpm` | Package manager |
| AUR | `yay -Syu` / `paru -Syu` |
| Nix/AppImage | Replace the AppImage; the app updates itself |

The app checks the signed feed on launch and every six hours. It never
restarts without asking. See [`updates.md`](updates.md).

## Data locations

| OS | App data |
|---|---|
| Linux | `~/.local/share/ai.graphcraft.relate` |
| macOS | `~/Library/Application Support/ai.graphcraft.relate` |
| Windows | `%APPDATA%\ai.graphcraft.relate` |

Projects are **where you create them** (a folder with `project.json`,
`files/`, and `graph/`). Deleting the app data directory does not delete your
project folders; deleting a project from the app does.

## Troubleshooting

| Symptom | Fix |
|---|---|
| AppImage won't start | Install `fuse2`/`libfuse2`, or run `--appimage-extract-and-run`. |
| Blank canvas on Linux | Try `WEBKIT_DISABLE_COMPOSITING_MODE=1`; check GPU/WebKitGTK 4.1. |
| `webkit2gtk-4.1` missing | Install the 4.1 package; 4.0 is not compatible with the current shell. |
| Sidecar missing | Reinstall the bundle; do not delete `binaries/relate-*` from a source build. |
| "storage locked" | Close a second app instance or a stale `relate serve` for the same project. |
| macOS "unidentified developer" | Right-click Open for beta; production builds are notarized. |
| Windows SmartScreen | Verify SHA256, then More info → Run anyway for beta. |
| Updates fail | Check the signed feed URL and network; `.deb`/`.rpm`/AUR update via package manager. |
| Project missing after reinstall | Projects are external folders; open the folder/bundle again. |

## Production / managed installs

- Verify `SHA256SUMS` and the updater signature before deployment.
- Pin a version for managed fleets; disable auto-update via the release channel
  policy if required.
- For Windows, use the MSI with your MDM; for macOS, use the signed `.pkg`/DMG
  workflow; for Linux, mirror the `.deb`/`.rpm`/AppImage and serve the update
  manifest from your own HTTPS host.
- Keep the Relate sidecar version pinned to the app release; mixing versions is
  unsupported.
