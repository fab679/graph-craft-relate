# Demo store — Crime Syndicate

A small, fictional investigation graph used for demos and screenshots.

- **Nodes:** 29
- **Relationships:** 55
- **Store path:** [`crime-investigation/graph/`](crime-investigation/graph/)
- **Project metadata:** [`crime-investigation/project.json`](crime-investigation/project.json)

The graph models a money-laundering and organized-crime investigation:
people, organizations, accounts, locations, events, and law enforcement, linked
by relationships such as `BOSS_OF`, `UNDERBOSS_OF`, `MEMBER_OF`, `OWNS`,
`TRANSFERS_TO`, `ATTENDED`, and `REPORTS_TO`.

## Open it

1. Launch Graph Craft Relate.
2. Go to **Projects → Import project**.
3. Select the `demo/crime-investigation` folder.
4. Open the imported project and run a search for `(any)-(any)` to load the graph.

The store is a normal Relate **directory** store: `graph/manifest.json`,
Parquet node/relationship parts, and the write-ahead log. There are no
credentials or absolute paths in it, and no lock files are committed.
