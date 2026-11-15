#!/usr/bin/env bash
# Install the Graph Craft skill pack locally for multiple agents.
#
# Primary path: the `skills` CLI can resolve this checkout as a package:
#   npx skills add <repo-or-path> -g -a '*' -y --skill '*'
# Fallback: copy into ~/.agents/skills and symlink into the agent skill dirs
# (Claude Code, Cursor, and the generic agent skills directory).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SKILLS=(
  "graph-craft-canvas"
  "graph-craft-code-architecture"
  "graph-craft-agent-memory"
  "graph-craft-data-modeling"
  "graph-craft-collaboration"
  "graph-craft-mcp-setup"
)
AGENT_DIRS=(
  "$HOME/.claude/skills"
  "$HOME/.cursor/skills"
  "$HOME/.config/agents/skills"
  "$HOME/.config/opencode/skills"
  "$HOME/.copilot/skills"
  "$HOME/.codex/skills"
)
GLOBAL_DIR="$HOME/.agents/skills"

echo "Graph Craft skills → $ROOT"

# 1) Try the official CLI against this checkout (no network needed if it
#    accepts a local package path; harmless if it falls back to a repo id).
if command -v npx >/dev/null 2>&1; then
  echo "Trying: npx skills add $ROOT -g -a '*' -y --skill '*'"
  if npx --yes skills add "$ROOT" -g -a '*' -y --skill '*' >/tmp/gc-skills-add.log 2>&1; then
    echo "Installed with the skills CLI."
    npx --yes skills list 2>/dev/null | sed -n '1,40p' || true
  else
    echo "skills CLI could not install from the local path; using the fallback."
    sed -n '1,6p' /tmp/gc-skills-add.log 2>/dev/null || true
  fi
fi

# 2) Ensure the global source dir has both skills (CLI may install only some
#    agents), then link into every agent dir we know about.
mkdir -p "$GLOBAL_DIR"
for s in "${SKILLS[@]}"; do
  if [[ ! -f "$ROOT/skills/$s/SKILL.md" ]]; then
    echo "Missing skill: $ROOT/skills/$s/SKILL.md" >&2
    exit 1
  fi
  rm -rf "$GLOBAL_DIR/$s"
  cp -R "$ROOT/skills/$s" "$GLOBAL_DIR/$s"
  echo "copied $s → $GLOBAL_DIR/$s"
done

for d in "${AGENT_DIRS[@]}"; do
  mkdir -p "$d"
  # Clean dangling graph-craft links from older installs (targets gone).
  for old in "$d"/graph-craft*; do
    [[ -L "$old" && ! -e "$old" ]] && rm -f "$old"
  done
  for s in "${SKILLS[@]}"; do
    rel="$(python3 -c "import os,sys; print(os.path.relpath(sys.argv[1], sys.argv[2]))" "$GLOBAL_DIR/$s" "$d")"
    ln -sfn "$rel" "$d/$s"
    echo "linked $d/$s → $rel"
  done
done

# Muse has its own skill store; install into the user scope.
if command -v muse >/dev/null 2>&1; then
  for s in "${SKILLS[@]}"; do
    muse skills install "$GLOBAL_DIR/$s" --scope user --force >/dev/null 2>&1 \
      && echo "muse: installed $s" \
      || echo "muse: could not install $s (run 'muse skills install $GLOBAL_DIR/$s --scope user')"
  done
fi

echo
echo "Installed skills:"
for s in "${SKILLS[@]}"; do
  printf '  %s  (%s)\n' "$s" "$GLOBAL_DIR/$s"
done
echo
echo "Repo install commands once pushed:"
echo "  npx skills add <owner/repo> -g"
echo "  npx skills add <owner/repo>"
echo "  npx skills add <owner/repo> --agent claude-code --skill graph-craft-canvas"
echo "  npx skills add <owner/repo> --agent opencode --skill graph-craft-canvas"
echo "  npx skills add <owner/repo> --agent copilot --skill graph-craft-canvas"
echo
echo "Restart agent hosts so they pick up the new skills."
