# Project conventions

## One graph per concern

| Concern | Project name |
|---|---|
| Code architecture | `Architecture — <repo>` |
| Personal/team memory | `Memory — <user|team>` |
| Project memory | `Memory — <project>` |
| Imported dataset | `Dataset — <name>` |
| Proposed model | `Model — <name>` |
| Temporary work | `Scratch — <topic>` |

Don't mix architecture, memory, and datasets. A new concern → a new project.

## Creating projects

- `create_project({label})` starts empty; on desktop the app asks the human to
  pick a folder. Expect a human and a possible timeout.
- `open_project({id})` switches; `list_projects` first.
- `rename_project`, `duplicate_project`, `delete_project` (exact label).
- The current project is one at a time; switching doesn't lose work, but the
  canvas scene is not automatically restored — open a perspective.

## Checkpoints

Save perspectives before and after big changes:

- `Architecture — baseline` / `Architecture — current`
- `Memory — overview` / `Memory — recent`
- `Proposed model` / `Imported` / `User edits`
- `Scratch — <topic>`

Use `set_notes` for provenance and `export_perspective` for sharing.

## Naming

- Labels are human names; ids/paths are stable.
- Prefix external libraries with ecosystem (`npm:react`, `pypi:fastapi`).
- Keep node labels short; put detail in props.

## Cleanup

- Delete test projects/nodes with exact confirmations.
- Archive/remove `Scratch` projects after use.
- Keep the memory/architecture graphs current; don't duplicate concerns.
