#!/usr/bin/env bash
# Export each app into a standalone repo directory (see docs/repo-split.md).
# Usage: ./scripts/split-repos.sh 0.2.0 [out-dir]
set -euo pipefail
VERSION="${1:?usage: split-repos.sh <core-version> [out-dir]}"
OUT="${2:-./split}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$OUT"

for APP in graph-craft graph-craft-relate; do
  DEST="$OUT/$APP"
  rm -rf "$DEST"
  mkdir -p "$DEST"
  # Exclude build outputs during the copy (target/ alone is gigabytes).
  tar -C "$ROOT/apps" -cf - \
    --exclude="$APP/node_modules" \
    --exclude="$APP/dist" \
    --exclude="$APP/src-tauri/target" \
    --exclude="$APP/src-tauri/binaries" \
    --exclude="$APP/src-tauri/gen" \
    "$APP" | tar -C "$OUT" -xf -
  (cd "$DEST" && npm pkg set dependencies.@graph-craft/core="$VERSION" >/dev/null)
  echo "exported $DEST (@graph-craft/core@$VERSION)"
done
echo "Next (after publishing @graph-craft/core@$VERSION): cd $OUT/<app> && npm install && npm run build"
echo "Desktop: ./src-tauri/fetch-binaries.sh && npm run build:tauri"
