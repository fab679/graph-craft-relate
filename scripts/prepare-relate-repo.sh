#!/usr/bin/env bash
# Build the standalone, Relate-only source tree for the private GitHub repo.
# Usage: ./scripts/prepare-relate-repo.sh [out-dir]
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$ROOT/split/graph-craft-relate}"
rm -rf "$OUT"
mkdir -p "$OUT"

copy() {
  local src="$1" dst="$2"
  mkdir -p "$(dirname "$dst")"
  tar -C "$(dirname "$src")" -cf - \
    --exclude='node_modules' \
    --exclude='dist' \
    --exclude='target' \
    --exclude='binaries' \
    --exclude='gen' \
    --exclude='skills' \
    "$(basename "$src")" | tar -C "$(dirname "$dst")" -xf -
}

copy "$ROOT/apps/graph-craft-relate" "$OUT/apps/graph-craft-relate"
for p in app-core graph-canvas canvas-mcp skills-relate; do
  copy "$ROOT/packages/$p" "$OUT/packages/$p"
done
mkdir -p "$OUT/skills"
cp -R "$ROOT/skills/." "$OUT/skills/"
copy "$ROOT/site" "$OUT/site"
copy "$ROOT/docs" "$OUT/docs"
copy "$ROOT/scripts" "$OUT/scripts"
copy "$ROOT/packaging" "$OUT/packaging"
cp "$ROOT/tsconfig.base.json" "$OUT/tsconfig.base.json"
cp "$ROOT/pnpm-workspace.yaml" "$OUT/pnpm-workspace.yaml"
cp "$ROOT/pnpm-lock.yaml" "$OUT/pnpm-lock.yaml"
cp "$ROOT/SKILLS.md" "$OUT/SKILLS.md"
cp "$ROOT/LICENSE" "$OUT/LICENSE"
cp "$ROOT/SECURITY.md" "$OUT/SECURITY.md"
cp "$ROOT/PRIVACY.md" "$OUT/PRIVACY.md"
cp "$ROOT/CHANGELOG.md" "$OUT/CHANGELOG.md"
cp "$ROOT/CONTRIBUTING.md" "$OUT/CONTRIBUTING.md"
cp "$ROOT/packaging/relate-repo/package.json" "$OUT/package.json"
cp "$ROOT/packaging/relate-repo/README.md" "$OUT/README.md"
cp "$ROOT/packaging/relate-repo/.gitignore" "$OUT/.gitignore"
mkdir -p "$OUT/.github/workflows"
cp "$ROOT/.github/workflows/pages.yml" "$OUT/.github/workflows/pages.yml"
cp "$ROOT/.github/workflows/release.yml" "$OUT/.github/workflows/release.yml"
cp "$ROOT/.github/workflows/publish-skills.yml" "$OUT/.github/workflows/publish-skills.yml"
cp "$ROOT/packaging/relate-repo/ci.yml" "$OUT/.github/workflows/ci.yml"

# The skills package builds its skills/ directory at pack time.
rm -rf "$OUT/packages/skills-relate/skills"
# No generated/built artifacts.
rm -rf "$OUT/apps/graph-craft-relate/node_modules" "$OUT/apps/graph-craft-relate/dist" \
  "$OUT/apps/graph-craft-relate/src-tauri/target" "$OUT/apps/graph-craft-relate/src-tauri/binaries" \
  "$OUT/apps/graph-craft-relate/src-tauri/gen"
echo "prepared $OUT"
echo "next: cd $OUT && pnpm install --lockfile-only && git init && git add -A && git commit -m 'initial'"
