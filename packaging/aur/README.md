# AUR package

`graph-craft-relate-bin` installs the signed AppImage under `/opt`, a
`/usr/bin/graph-craft-relate` launcher, a desktop entry, and the icon.

## Publish

1. Publish the release AppImages to a **public** release channel first; the
   private source repo's assets are not downloadable by AUR users.
2. Replace the `sha256sums_*` `SKIP` values with the release AppImage hashes.
3. Confirm the release asset names match `Graph-Craft-Relate_<ver>_amd64.AppImage`
   and `..._aarch64.AppImage`.
4. Generate `.SRCINFO`:

   ```bash
   makepkg --printsrcinfo > .SRCINFO
   ```

5. Push `PKGBUILD`, `.SRCINFO`, `.desktop`, and `.png` to the AUR repository
   `ssh://aur@aur.archlinux.org/graph-craft-relate-bin.git`.

The `-bin` package uses the AppImage; a source package can build with the Tauri
toolchain and `webkit2gtk-4.1`.
