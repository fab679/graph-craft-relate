# Graph model schema

## Model object

```json
{
  "name": "Crime syndicate",
  "source": ["people.csv", "orgs.csv", "edges.csv"],
  "entities": [
    {
      "type": "Person",
      "label": "Person",
      "key": "person_id",
      "source": "people.csv",
      "attrs": [
        {"column": "name", "prop": "name", "type": "string"},
        {"column": "age", "prop": "age", "type": "int"},
        {"column": "city", "prop": "city", "type": "string"}
      ]
    }
  ],
  "rels": [
    {
      "type": "MEMBER_OF",
      "from": "Person",
      "to": "Organization",
      "via": {"source": "edges.csv", "fromCol": "person_id", "toCol": "org_id"},
      "cardinality": "N:M",
      "direction": "out"
    }
  ]
}
```

## Entity guidance

- One entity per source table/view/file (or per logical type when denormalized).
- Keys: stable ids; if absent, derive a deterministic key and mark it.
- Attributes: include display fields, filters, dates, geo, numeric metrics.
- Keep raw columns in props only when needed; avoid PII/secrets.
- Mark `required`, `unique`, `indexed` where the source supports it.

## Relationship guidance

- Predicates are verbs/nouns: `MEMBER_OF`, `OWNS`, `LOCATED_IN`, `ROUTE_TO`.
- `via` records the join columns; include the source file/table.
- Direction: `out` from `from` to `to`; use `in` when the source is reversed.
- Cardinality: `1:1`, `1:N`, `N:M`.
- **Relationship properties (facets) are supported.** Put facts about the
  connection on the edge, not the nodes: `since`/`until`/`observed_at`
  (datetime), `weight`/`cost`/`duration` (numeric, usable as path weights),
  `confidence`, `source`/`evidence`, `role`, `share`, `status`. They show in
  the edge inspector, travel in scene exports when props are included, and are
  read by `get_scene({includeProps:true})` as `edges[].facets`.
- Avoid relationships with no join evidence; mark inferred edges with
  confidence.

## Attribute types

`string`, `int`, `float`, `bool`, `datetime`, `geo` (lat/lng), `list`, `json`.
Use `geo` for map layouts and radius search; use `datetime` for timeline
layouts/time filters.

## Quality checks

- Missing/duplicate keys; orphan foreign keys; high null rates; type
  mismatches; ambiguous joins; PII columns; very high cardinality.
- Record counts/samples (redacted) as `Risk`/`Quality` nodes.

## Preview graph

For review, create:
- `Entity` nodes (or one node per entity with attributes in props).
- `Relationship` nodes or edges between entity nodes.
- `Attribute` nodes only when the review needs per-column detail.
- `Quality`/`Risk` nodes linked to entities.

Style entity/relationship types; `fit`; `save_perspective("Proposed model")`.
