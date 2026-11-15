#!/usr/bin/env bash
# Seed once (empty store), then serve HTTP + Bolt + MCP.
set -euo pipefail
DB=/data/graph
if [ ! -e "$DB" ]; then
  echo "seeding $DB..."
  relate query --database "$DB" < /seed/seed.cypher
fi
# Flags verified on relate v1.0.1 (Slice 0): --host defaults to loopback,
# so bind-all is explicit here; auth comes from RELATE_AUTH (see compose).
exec relate serve --database "$DB" --host 0.0.0.0 --bolt 7687 --http 7474 --mcp 7475
