# Graph modeling use cases

Use these as starting shapes, not fixed schemas. Keep names specific to the
domain and record keys, direction, cardinality, time, and provenance.

## Investigation and fraud

- Nodes: `Person`, `Account`, `Device`, `Location`, `Transaction`, `Document`.
- Edges: `OWNS`, `USED`, `SENT`, `RECEIVED`, `AT`, `MENTIONS`, `RELATED_TO`.
- Reify `Transaction` when amount/parties/time matter; put `confidence`,
  `source`, and `observedAt` on inferred links.
- Questions: who shares a device, what path connects two entities, which
  accounts moved money through the same location in a window.

## Supply chain and logistics

- Nodes: `Supplier`, `Facility`, `Product`, `Shipment`, `Route`, `Certification`.
- Edges: `SUPPLIES`, `PRODUCES`, `SHIPS_TO`, `PART_OF`, `CERTIFIED_BY`.
- Facets: `quantity`, `unit`, `leadTimeDays`, `validFrom`, `validTo`, `cost`.
- Questions: single points of failure, alternate routes, supplier exposure,
  shipments affected by a facility event.

## Knowledge graph and research

- Nodes: `Entity`, `Concept`, `Document`, `Claim`, `Person`, `Organization`.
- Edges: `MENTIONS`, `RELATES_TO`, `SUPPORTS`, `CONTRADICTS`, `AUTHORED`.
- Facets: `confidence`, `source`, `page`, `quote`, `observedAt`.
- Keep claims reified when they need evidence and provenance.
- Questions: what supports this claim, which sources disagree, what connects
  two concepts.

## Code architecture

- Nodes: `Repository`, `Package`, `Module`, `File`, `Service`, `API`, `Test`.
- Edges: `DEPENDS_ON`, `IMPORTS`, `EXPOSES`, `CALLS`, `TESTS`, `OWNS`, `PART_OF`.
- Properties: path, language, loc, owner, lastCommit, criticality.
- Questions: dependency cycles, hotspots, impact of a change, ownership gaps.

## Data lineage and governance

- Nodes: `Dataset`, `Table`, `Column`, `Job`, `Report`, `Policy`, `Owner`.
- Edges: `READS`, `WRITES`, `DERIVED_FROM`, `PRODUCES`, `GOVERNED_BY`, `OWNS`.
- Facets: `runId`, `startedAt`, `finishedAt`, `status`, `rowCount`.
- Questions: upstream/downstream impact, stale reports, policy coverage.

## Recommendations

- Nodes: `User`, `Item`, `Category`, `Session`, `Event`.
- Edges: `VIEWED`, `PURCHASED`, `LIKED`, `IN_CATEGORY`, `SIMILAR_TO`.
- Reify `Event` if it has timestamp/context; otherwise use edge facets.
- Questions: co-purchase, similar users, cold-start paths, category affinity.

## IoT and network operations

- Nodes: `Device`, `Sensor`, `Site`, `Reading`, `Alarm`, `Link`.
- Edges: `LOCATED_AT`, `MEASURED`, `TRIGGERED`, `CONNECTED_TO`, `PART_OF`.
- Readings are high-volume: reify only when needed; otherwise aggregate and
  keep a sample/rollup node.
- Questions: blast radius, correlated alarms, site dependency, capacity.

## Agent memory and collaboration

- Nodes: `Person`, `Preference`, `Project`, `Decision`, `Task`, `Session`,
  `Source`, `Agent`.
- Edges: `PREFERS`, `WORKING_ON`, `DECIDED`, `OWNS`, `REMEMBERS`,
  `SUPERSEDES`, `WORKED_ON`.
- Properties: `confidence`, `sensitivity`, `source`, `observedAt`,
  `supersedes`, `status`.
- Keep memories small, provenance-rich, and user-editable. Never store
  credentials or sensitive personal data.
