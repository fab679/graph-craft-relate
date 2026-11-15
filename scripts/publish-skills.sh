#!/usr/bin/env bash
# Build and publish the Relate agent-skills npm package.
# Requires `npm login` (or NODE_AUTH_TOKEN) and publish rights for the name.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PKG="$ROOT/packages/skills-relate"
DRY="${1:-}"

if ! npm whoami >/dev/null 2>&1; then
  echo "npm is not authenticated. Run: npm login" >&2
  echo "Then re-run: $0" >&2
  exit 1
fi

cd "$PKG"
node build.mjs
if [ "$DRY" = "--dry-run" ]; then
  npm publish --dry-run --access public
else
  npm publish --access public
fi
