#!/usr/bin/env python3
"""Adds response-zone assignments for address-lookup neighborhoods.

The 10 response zone polygons live in docs/response_zones_d10.geojson. Some
neighborhood names from the address index are not in the hand-kept table in
docs/response_zone_neighborhoods.json. For each of those names, this script
checks the real address coordinates in docs/addresses.json against the zone
polygons. A name gets a zone only when every address point that falls inside a
response zone falls inside the same zone. Names with no zone points, or points
in more than one zone, stay out of the table and are shown as "Unknown zone" on
the map instead of being dropped.

Existing table entries are kept as they are.
"""

import json
import re
from collections import defaultdict
from pathlib import Path

from build_address_index import ShapeIndex, shape_contains

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
ADDRESSES_PATH = DOCS / "addresses.json"
RESPONSE_ZONES_PATH = DOCS / "response_zones_d10.geojson"
ZONE_NEIGHBORHOODS_PATH = DOCS / "response_zone_neighborhoods.json"


def normalize_neighborhood(name):
    return re.sub(r"\s+n\.?a\.?c?\.?$", "", str(name or "").strip(), flags=re.IGNORECASE).strip().lower()


def main():
    zones = ShapeIndex()
    zones.add_file(RESPONSE_ZONES_PATH, "zone")

    addresses = json.loads(ADDRESSES_PATH.read_text(encoding="utf-8"))
    neighborhoods = addresses.get("neighborhoods") or []
    rows = addresses.get("addresses") or []

    zones_by_name = defaultdict(set)
    for row in rows:
        neighborhood_id = row[4]
        if not isinstance(neighborhood_id, int) or neighborhood_id < 0 or neighborhood_id >= len(neighborhoods):
            continue
        key = normalize_neighborhood(neighborhoods[neighborhood_id])
        if not key:
            continue
        zones_by_name[key]
        lng = float(row[7])
        lat = float(row[6])
        for position in zones.candidates(lng, lat):
            shape = zones.shapes[position]
            if shape_contains(shape, lng, lat):
                zones_by_name[key].add(int(shape[0]))

    mapping = json.loads(ZONE_NEIGHBORHOODS_PATH.read_text(encoding="utf-8"))
    added = []
    for key, found in sorted(zones_by_name.items()):
        if key in mapping:
            continue
        if len(found) == 1:
            mapping[key] = next(iter(found))
            added.append((key, mapping[key]))

    ordered = {key: mapping[key] for key in sorted(mapping)}
    text = json.dumps(ordered, ensure_ascii=False, indent=2) + "\n"
    ZONE_NEIGHBORHOODS_PATH.write_text(text.replace("\n", "\r\n"), encoding="utf-8", newline="")

    unknown = sorted(key for key, found in zones_by_name.items() if key not in mapping)
    print(f"Added {len(added)} neighborhood zone assignments:")
    for key, zone in added:
        print(f"  {key}: {zone}")
    print(f"Keys in table: {len(ordered)}")
    print(f"Neighborhood names shown as unknown: {len(unknown)}")


if __name__ == "__main__":
    main()
