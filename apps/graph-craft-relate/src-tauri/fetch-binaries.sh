#!/usr/bin/env bash
# Fetch the pinned `relate` sidecar binary for Tauri `externalBin`.
# Verifies SHA256 against the release manifest entry (same trust pattern
# as the app Dockerfile). Target triples follow the Tauri sidecar rule:
# binaries/relate-<target-triple>.
set -euo pipefail
cd "$(dirname "$0")"

RELATE_VERSION="${RELATE_VERSION:-1.0.1}"
TRIPLE="${TARGET_TRIPLE:-$(rustc -vV 2>/dev/null | grep '^host:' | cut -d' ' -f2 || echo x86_64-unknown-linux-gnu)}"

case "$TRIPLE" in
  x86_64-unknown-linux-gnu) ASSET="relate-linux-amd64" ;;
  aarch64-unknown-linux-gnu) ASSET="relate-linux-arm64" ;;
  x86_64-apple-darwin) ASSET="relate-darwin-amd64" ;;
  aarch64-apple-darwin) ASSET="relate-darwin-arm64" ;;
  x86_64-pc-windows-msvc) ASSET="relate-windows-amd64.exe" ;;
  *) echo "unsupported target triple: $TRIPLE" >&2; exit 2 ;;
esac

mkdir -p binaries
OUT="binaries/relate-$TRIPLE"
[ "$TRIPLE" = "x86_64-pc-windows-msvc" ] && OUT="$OUT.exe"

echo "fetching $ASSET (relate v$RELATE_VERSION) for $TRIPLE..."
curl -sSfL -o "$OUT" "https://github.com/relatedb/relate/releases/download/v${RELATE_VERSION}/${ASSET}"
curl -sSfL "https://github.com/relatedb/relate/releases/download/v${RELATE_VERSION}/SHA256SUMS" \
  | awk -v asset="$ASSET" -v out="$OUT" '$2 == asset { print $1"  "out }' > /tmp/relate-sidecar.sum
[ -s /tmp/relate-sidecar.sum ] || { echo "no checksum entry for $ASSET" >&2; exit 1; }
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum -c /tmp/relate-sidecar.sum
else
  shasum -a 256 -c /tmp/relate-sidecar.sum
fi
chmod +x "$OUT"
echo "ready: $OUT"
