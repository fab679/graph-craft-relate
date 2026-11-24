# Bulk import for agents

`bulk_create` creates many draft nodes and relationships in one MCP call.
Nothing is written to the database until `sync_drafts` (or `sync:true`).
Use it instead of calling `create_node`/`create_edge` once per row.

## Tool shape

```json
{
  "nodes": [
    {"key": "p1", "type": "Person", "label": "Ada Lovelace",
     "props": {"name": "Ada Lovelace", "born": 1815}},
    {"key": "m1", "type": "Movie", "label": "The Matrix",
     "props": {"title": "The Matrix", "year": 1999}}
  ],
  "edges": [
    {"from": "p1", "to": "m1", "pred": "ACTED_IN",
     "facets": {"role": "Neo", "validFrom": "1999-03-31"}}
  ],
  "sync": false,
  "applySchema": false
}
```

- `key` is a stable local reference used by edges. It is not stored unless you
  put it in props.
- `from`/`to` resolve by key, display name, temp id, or an existing scene id.
- `type`/`pred` must be valid schema names (letters, digits, underscore).
- `props` values should already be typed: numbers as numbers, booleans as
  booleans, ISO-8601 strings for datetimes, `{lat, lng}` or the engine's geo
  format for coordinates.
- `facets` are relationship properties: `role`, `weight`, `cost`,
  `validFrom`, `validTo`, `source`, `confidence`, and so on.
- `sync:true` writes immediately; `applySchema:true` applies schema changes
  without a review prompt. Default is draft-only, which is safer.
- `limit` caps this import (default: 10,000, the full scene cap; pass a smaller number for a subset).
  Pass `limit: 10000` to render a typical full graph, or a smaller number for a
  subset.
- Dedupe: nodes already on the canvas are reused by id or category+caption;
  existing edges are skipped. The result reports `nodes`, `edges`, `ids`, and
  `skipped` reasons.

## Limits and render size

- The scene renders up to **10,000 nodes**. `bulk_create` accepts up to 10,000
  nodes per call.
- Settings → Search and scene limits controls the render/search cap. Use
  **All (10k)** for a graph that small; use **Subset (1k)** or a lower number
  for a large graph.
- If the graph is larger than 10,000 nodes, import/query a subset: filter by
  type, time, geography, or a seed neighbourhood. Use the Neo4j import portal
  or the Relate DB MCP for the full dataset, then render a perspective.
- The MCP `get_scene`/`run_search` limits also accept up to 10,000.

## CSV → JSON recipe

Parse and type the CSV outside the canvas, then send one `bulk_create`.
Never paste secrets or PII into prompts or props.

Python:

```python
import csv, json

def num(v):
    if v == "": return None
    try: return int(v)
    except ValueError:
        try: return float(v)
        except ValueError: return v

nodes, edges = [], []
with open("people.csv", newline="", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        nodes.append({
            "key": row["person_id"],
            "type": "Person",
            "label": row["name"],
            "props": {
                "personId": row["person_id"],
                "name": row["name"],
                "born": num(row.get("born")),
            },
        })
with open("acted_in.csv", newline="", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        edges.append({
            "from": row["person_id"],
            "to": row["movie_id"],
            "pred": "ACTED_IN",
            "facets": {"role": row.get("role", ""), "source": "acted_in.csv"},
        })
print(json.dumps({"nodes": nodes, "edges": edges}, indent=2))
```

Then call `bulk_create` with that JSON (or split into chunks of 1,000–5,000
rows for very large files).

Node:

```js
import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
const rows = parse(readFileSync("people.csv"), { columns: true, skip_empty_lines: true });
const nodes = rows.map((r) => ({
  key: r.person_id, type: "Person", label: r.name,
  props: { personId: r.person_id, name: r.name, born: r.born ? Number(r.born) : null },
}));
```

## Workflow

1. `get_canvas_state` / `get_schema` / `get_drafts` — confirm project, revision,
   existing types, and pending drafts.
2. Show the proposed model; ask for approval if the schema is new.
3. `bulk_create({nodes, edges})` — draft only.
4. `get_drafts` — inspect counts and skipped reasons.
5. `sync_drafts({applySchema:true})` after approval; handle
   `schema_review_required` if you omit `applySchema`.
6. `get_project` / `get_scene` — verify counts and sample.
7. `save_perspective("Imported — <source>")` and `set_notes` with source,
   timestamp, mapping, and known quality issues.
8. Run a small search or analysis to prove the import is usable.

## Quality checks

- Counts: source rows vs created nodes/edges; `skipped` should be empty or
  explained.
- Keys: no duplicate keys; every edge endpoint resolves.
- Types: no numeric strings where numbers are expected; dates ISO/UTC.
- Orphans: edges whose endpoints are missing.
- Cardinality: no unexpected `N:M` explosion; no supernode from a bad join.
- Sensitive data: redact PII/secrets before sending props.
- Backup: save a perspective before replacing an existing dataset.

## Chunking and idempotency

For more than 5,000 rows, send chunks (1,000–5,000) with stable keys. Re-running
a chunk is safe when keys/captions match: the importer dedupes by id or
category+caption and skips existing edges. Still verify counts after each chunk.
