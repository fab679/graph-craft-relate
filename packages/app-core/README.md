# @graph-craft/core

The shared app shell: every feature both crafts ship, coded against `GraphStore` — never against a backend.

- `src/store/` — the database contract + context + schema-draft builder
- `src/search/` — pattern parsing + Bloom-style builder
- `src/app/` — `App` shell + constants
- `src/hooks/` — scene, drafts, algorithms, groups, derived, scenes, shortcuts
- `src/components/` — search bar, detail card, menus, dialogs, legend
- `src/panels/` — the nine dock panels · `src/dock/` `src/ui/` `src/icons/`
- `src/lib/` — derive, algorithms, graphology adapters · `src/styles/` — CSS
