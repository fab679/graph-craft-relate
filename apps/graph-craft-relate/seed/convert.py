#!/usr/bin/env python3
"""Convert the graph-craft movies seed (Dgraph mutation JSON) to seed.cypher.

Usage: python3 convert.py  (reads ../../graph-craft/seed/data.json, writes seed.cypher)

Notes:
- Relationship names keep their Dgraph spelling (acted_in, ...) for cross-craft parity.
- The GeoJSON `loc` objects become lat/lng floats (Cypher has no map-valued
  properties; native point() seeding is a TODO once the wire format is verified).
- `_seed` keys stage blank-node identity for the relationship pass and are
  removed at the end.
"""
import json
from pathlib import Path

SRC = Path(__file__).parent / "../../graph-craft/seed/data.json"
DST = Path(__file__).parent / "seed.cypher"

EDGE_KEYS = ["acted_in", "directed", "has_genre", "produced_by"]


def lit(v):
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, str):
        return "'" + v.replace("\\", "\\\\").replace("'", "\\'") + "'"
    raise ValueError(f"unsupported seed value: {v!r}")


def main():
    objs = json.load(open(SRC))["set"]
    node_lines, rel_lines = [], []
    for o in objs:
        label = o["dgraph.type"]
        props = {"_seed": o["uid"]}
        for k, v in o.items():
            if k in ("uid", "dgraph.type") or k in EDGE_KEYS:
                continue
            if k == "loc" and isinstance(v, dict):  # GeoJSON point -> lat/lng
                lng, lat = v["coordinates"]
                props["lng"], props["lat"] = float(lng), float(lat)
                continue
            props[k] = v
        body = ", ".join(f"`{k}`: {lit(v)}" for k, v in props.items())
        node_lines.append(f"CREATE (:`{label}` {{ {body} }})")
        for k in EDGE_KEYS:
            for t in o.get(k, []) or []:
                rel_lines.append(
                    f"MATCH (a {{`_seed`: {lit(o['uid'])}}}), (b {{`_seed`: {lit(t['uid'])}}}) "
                    f"CREATE (a)-[:`{k}`]->(b)"
                )
    # Every line is its own statement: chaining them would rebind the a/b
    # variables as filters and silently match nothing after the first MATCH.
    script = ";\n".join(node_lines + rel_lines)
    script += ";\nMATCH (n) WHERE n._seed IS NOT NULL REMOVE n._seed;\n"
    DST.write_text(script)
    print(f"wrote {DST} ({len(node_lines)} nodes, {len(rel_lines)} rels)")


if __name__ == "__main__":
    main()
