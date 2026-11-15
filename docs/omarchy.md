# Omarchy theme follow

Graph Craft Relate can mirror the current **Omarchy** theme and accent. The
option appears only when the app detects Omarchy; on other desktops it is
absent.

## What it reads

The desktop shell runs:

```bash
omarchy theme current
omarchy theme dir "<current theme>"
```

It then reads that theme's `colors.toml`, preferring the user's slugged
overlay (for example `~/.config/omarchy/themes/tux-ninja/colors.toml`) and
falling back to the stock theme directory under its slug (for example
`/usr/share/omarchy/themes/catppuccin-latte/colors.toml`). `omarchy theme dir`
can report the stock display-name directory even when the colors live
elsewhere. If a theme omits `mode`, light/dark is inferred from the
background. It maps:

| Omarchy | App |
|---|---|
| `mode` | dark/light theme |
| `accent` | accent color |
| `background` / `darker_background` | app background |
| `lighter_background` / `background` | panels |
| `foreground` | ink |
| `muted` / `dark_foreground` | muted text |
| `selection` / `dark_foreground` | rules |

If a palette's `muted` or `accent` is too dark for app copy (The Matrix uses
`#2A2A2A` on black), the app lifts it toward the theme foreground until it is
readable. No Omarchy files are modified. The app only reads them.

## Behavior

- New installs on Omarchy follow the theme/accent by default.
- Existing installs that already chose a theme/accent keep it; they can enable
  **Settings → Omarchy → Follow the Omarchy theme and accent**.
- Choosing a theme or accent manually turns follow off.
- The setting is global (not per project).
- The option is hidden when `~/.config/omarchy` is absent or `omarchy` cannot
  report a theme.
- The desktop shell watches Omarchy’s theme/state directories and notifies the
  app immediately when the theme changes; a 30-second poll remains as a
  fallback. A theme switch is picked up without a restart. It does not modify
  Omarchy or install a hook.

## Test

On Omarchy:

```bash
omarchy theme current
omarchy theme dir "$(omarchy theme current)"
cat "$(omarchy theme dir "$(omarchy theme current)")/colors.toml"
```

Then open Settings; the Omarchy section should appear with the current theme
name. Toggle it and confirm the app chrome/canvas accent changes.
