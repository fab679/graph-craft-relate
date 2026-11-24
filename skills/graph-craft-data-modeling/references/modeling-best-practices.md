# Graph data modeling: practical rules

This is the working checklist for agents modeling a graph in Graph Craft
Relate. It combines property-graph practice from Neo4j and Memgraph with the
constraints of this canvas: labels drive color/legend, relationship types drive
traversal, and the scene renders at most 10,000 nodes at once.

## 1. Start from questions, not tables

Write down the questions the graph must answer before choosing labels:

- What are the entities, and what makes each one unique?
- Which traversals matter: one hop, two hops, paths, neighbourhoods?
- Which filters matter: time, geography, category, score, status?
- What must be shown in the legend, and what is only a property?
- Which facts are immutable events, and which are current state?

Model for those access patterns. A graph that mirrors a relational schema
without asking these questions usually produces too many node types and too
few useful relationships.

## 2. Nouns become nodes, verbs become relationships

| Source concept | Usually | Why |
|---|---|---|
| Customer, order, product, device, person | Node | Has identity and attributes |
| Purchase, shipment, call, login, diagnosis | Relationship or event node | Connects entities; reify if it has its own lifecycle/participants |
| Category, region, status, team | Node if shared and traversed | Avoid arrays of category names on every row |
| Email, phone, address | Property or separate node | Property if only displayed; node if shared/deduplicated |
| Join table with only two foreign keys | Relationship | Put join columns on the relationship as facets |
| Join table with attributes, dates, actor, amount | Relationship facets, or an event node | Reify when the connection itself is queried/identified |

Do not turn every column into a node. Do not turn every relationship into a
node either. Reify when the connection has identity, lifecycle, participants,
or its own events.

## 3. Naming conventions

Use one convention consistently within a project:

- **Labels:** `PascalCase`, singular: `Person`, `Movie`, `Shipment`.
- **Relationship types:** `UPPER_SNAKE_CASE`, verb-like: `ACTED_IN`,
  `MEMBER_OF`, `DEPENDS_ON`.
- **Properties:** `camelCase`: `displayName`, `validFrom`, `observedAt`.
- **Keys:** stable business keys, not display names: `personId`, `imoNumber`,
  `commitSha`.
- **Booleans:** `isActive`, `hasLicense`; avoid `status: true`.
- **Dates/times:** ISO-8601 UTC strings or the engine temporal type;
  `validFrom`/`validTo` for intervals.

Avoid near-duplicates (`Person` vs `person`, `ACTED_IN` vs `actedIn`). Reuse
the existing type/predicate; a new type is a schema decision, not a styling
decision.

## 4. Direction and cardinality

- Direction should carry meaning. `Person -[:ACTED_IN]-> Movie` and
  `Movie -[:IN_GENRE]-> Genre` read naturally.
- If both directions are equally meaningful, keep one canonical direction and
  traverse backwards in queries; avoid storing both `PARENT_OF` and `CHILD_OF`.
- Record cardinality in the model (`1:1`, `1:N`, `N:M`) even though the engine
  does not enforce it. It guides uniqueness checks and UI expectations.
- Self-loops and parallel edges are allowed, but make their meaning explicit
  (`REPORTS_TO`, `MENTIONS`, `SAME_AS`).

## 5. Properties: node vs relationship

- Entity-specific facts go on the node (`Person.name`, `Movie.released`).
- Connection-specific facts go on the relationship (`ACTED_IN.role`,
  `SHIPPED.quantity`, `DEPENDS_ON.versionRange`).
- Weighted graphs store the weight on the edge: `weight`, `cost`, `duration`,
  `distanceKm`.
- Relationship facets are first-class in Graph Craft Relate: they appear in the
  edge inspector, travel in scene exports when included, and are returned by
  `get_scene({includeProps:true})` as `edges[].facets`.
- Use temporal facets for validity: `validFrom`, `validTo`, `observedAt`,
  `source`, `confidence`.
- If a value is shared by many nodes and frequently filtered/traversed,
  consider a node (`Category`, `Region`, `Team`) and a relationship. If it is
  only displayed, keep it as a property.

## 6. Reify relationships into event nodes when needed

Use an event/association node when the connection:

- has its own identifier or lifecycle (order, shipment, admission, case);
- has more than two participants (meeting, transaction, incident);
- is itself the subject of facts or analysis (amount, outcome, duration);
- needs a time series or status history;
- must be linked to documents, evidence, or provenance.

Pattern:

```text
(Customer)-[:PLACED]->(Order)-[:CONTAINS {quantity, unitPrice}]->(Product)
(Order)-[:SHIPPED_BY]->(Carrier)
(Order)-[:DELIVERED_TO]->(Address)
```

The `Order` node is not a replacement for the `PLACED` edge; it is a new entity
because the order has identity and many facts.

## 7. Temporal modeling

Choose one of these patterns and document it:

- **Validity interval on the edge:** `(A)-[:EMPLOYED_BY {validFrom, validTo}]->(B)`.
  Good for slowly changing relationships. Use `validTo = null` for current.
- **Event node:** `(Person)-[:PERFORMED]->(EmploymentEvent)-[:AT]->(Company)`.
  Good for history, audit, multiple changes, and event-level properties.
- **Snapshot node:** `(:Snapshot {at, source})` linked to observed entities.
  Good for periodic imports and comparisons.
- **Bit-valid vs transaction-valid:** if both matter, record
  `validFrom/validTo` (when the fact was true) and
  `recordedAt/supersededAt` (when the system learned it).

Rules:

- Store times in UTC; keep the source timezone as a property if it matters.
- Use half-open intervals `[validFrom, validTo)` to avoid overlap ambiguity.
- Never overwrite history silently; add a new version/event and mark the old
  one superseded.
- Filter with the Time panel for datetime properties; use `validFrom`/`validTo`
  facets when the edge itself is time-bound.

## 8. Provenance and confidence

For imported or inferred facts, record:

- `source`: file, URL, system, conversation, or agent.
- `sourceRef`: row id, document id, commit, or query.
- `observedAt` / `importedAt`: ISO timestamp.
- `confidence`: 0–1 for inferred/merged facts.
- `method`: rule, model, human, or join.
- `supersedes`: id of the prior fact when correcting history.

Keep provenance on the fact it describes. Do not put one global source on a
whole graph if different rows came from different sources.

## 9. Avoid supernodes and array scans

- A node with tens of thousands of relationships (a shared category, country,
  or “unknown” placeholder) becomes a traversal bottleneck and a visual hub.
- Prefer specific relationship types and intermediate nodes when they remove
  irrelevant traversal.
- Do not store `categories: ["Dairy", "Organic"]` and scan arrays; use
  `(:Product)-[:BELONGS_TO]->(:Category)`.
- Avoid one node per property. Over-normalization increases memory and makes
  simple questions require many hops.
- Use indexes/constraints on anchor properties (`id`, `name`, `email`) that
  start traversals; do not index every property.

## 10. Multi-label nodes

Graph Craft Relate preserves all labels; the displayed category is the least
frequent/most specific label so a common label does not take color preference.

- Use multiple labels for roles: `:Person:Employee`, `:Movie:Documentary`.
- Keep one stable `cat`/primary display label per node.
- Do not create a separate node for each role when labels express it.
- When merging multi-label imports, dedupe by id first, then by
  category+caption.

## 11. Hierarchy and categories

- Model hierarchy as relationships (`PART_OF`, `REPORTS_TO`, `SUBCLASS_OF`),
  not as a path string in a property.
- Keep a `root`/`parent` relationship direction consistent.
- If hierarchy depth is small and fixed, a property (`level`) is fine for
  display; use relationships for traversal.
- For taxonomy, use `Category` nodes and `BELONGS_TO` edges; do not duplicate
  category names as arrays.

## 12. Use-case shapes

- **Investigation / fraud:** `Person`, `Account`, `Device`, `Transaction`,
  `Location`; edges `OWNS`, `USED`, `SENT`, `AT`, `RELATED_TO` with confidence
  and source. Reify transactions as event nodes when amounts/parties matter.
- **Supply chain:** `Supplier`, `Facility`, `Product`, `Shipment`, `Route`;
  edges `SUPPLIES`, `PRODUCES`, `SHIPS_TO`, `PART_OF` with `quantity`,
  `leadTimeDays`, `validFrom`.
- **Knowledge graph:** `Entity`, `Concept`, `Document`, `Claim`; edges
  `MENTIONS`, `RELATES_TO`, `SUPPORTS`, `CONTRADICTS` with source/confidence.
- **Code architecture:** `Repository`, `Package`, `Module`, `File`, `Service`,
  `API`; edges `DEPENDS_ON`, `IMPORTS`, `EXPOSES`, `OWNS`. Keep file paths as
  properties; use `PART_OF` for containment.
- **Data lineage:** `Dataset`, `Table`, `Column`, `Job`, `Report`; edges
  `READS`, `WRITES`, `DERIVED_FROM`, `PRODUCES` with timestamps and owner.
- **IoT / network:** `Device`, `Sensor`, `Site`, `Reading`, `Alarm`; edges
  `LOCATED_AT`, `MEASURED`, `TRIGGERED`, `CONNECTED_TO`; reify readings as
  event nodes if high volume, otherwise facets on the device-site edge.
- **Agent memory:** `Person`, `Preference`, `Project`, `Decision`, `Task`,
  `Session`, `Source`; edges `PREFERS`, `WORKING_ON`, `DECIDED`, `OWNS`,
  `REMEMBERS`, `SUPERSEDES`. Keep facts small and provenance-rich.

## 13. Anti-patterns

- Mirroring every relational table and join table without asking questions.
- Storing shared categories as arrays and scanning them.
- Putting connection facts on nodes (`Person.companyName` instead of
  `WORKS_AT`).
- Duplicating the same entity with slightly different captions.
- One mega-node connected to everything.
- Free-form status strings instead of a small controlled vocabulary.
- Dates as locale strings; use ISO/UTC or temporal types.
- Mixing multiple datasets in one project.
- Importing without a model review or a backup perspective.

## 14. Agent checklist before import

- [ ] Questions/access patterns written down.
- [ ] Every entity has a stable key and a unique display caption.
- [ ] Every relationship has a clear type, direction, and endpoints.
- [ ] Connection facts are facets/event nodes, not node props.
- [ ] Temporal and provenance fields chosen and documented.
- [ ] No arrays used for traversable categories.
- [ ] No obvious supernode or duplicate entity.
- [ ] Naming conventions consistent with the project.
- [ ] Model preview shown and approved by the user.
- [ ] Backup perspective saved before replacing data.
- [ ] Import counts verified; sample inspected; quality notes recorded.

## Sources

- Neo4j GraphAcademy, *Graph Data Modeling Core Principles*:
  https://neo4j.com/graphacademy/training-gdm-40/03-graph-data-modeling-core-principles/
- Memgraph docs, *Graph data model*:
  https://memgraph.com/docs/data-modeling/graph-data-model
- Memgraph docs, *Graph data modeling best practices*:
  https://memgraph.com/docs/data-modeling/best-practices
- Neo4j docs, *Relational to graph modeling*:
  https://neo4j.com/docs/getting-started/data-modeling/relational-to-graph-modeling/
