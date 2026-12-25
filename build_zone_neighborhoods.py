#!/usr/bin/env python3
"""Adds response-zone assignments for address-lookup neighborhoods.

The 10 response zone polygons live in docs/response_zones_d10.geojson and the
official District 10 boundary lives in docs/district10_boundary.geojson. Some
neighborhood names from the address index are not in the hand-kept table in
docs/response_zone_neighborhoods.json. For each of those names, this script
checks the real address coordinates in docs/addresses.json against the zone
polygons, ignoring addresses outside District 10. A name gets a zone only when
every inside-District-10 address point for that name falls in the same response
zone. Names with no zone points, mixed zones, or addresses inside District 10
outside every zone stay out of the table and are shown as "Unassigned" on the
map instead of being dropped.

Existing table entries from the response zone source are kept as they are.
"""

import json
import re
from collections import defaultdict
from pathlib import Path

from build_address_index import ShapeIndex, shape_contains

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
ADDRESSES_PATH = DOCS / "addresses.json"
DISTRICT_BOUNDARY_PATH = DOCS / "district10_boundary.geojson"
RESPONSE_ZONES_PATH = DOCS / "response_zones_d10.geojson"
ZONE_NEIGHBORHOODS_PATH = DOCS / "response_zone_neighborhoods.json"


def normalize_neighborhood(name):
    return re.sub(r"\s+n\.?a\.?c?\.?$", "", str(name or "").strip(), flags=re.IGNORECASE).strip().lower()


def contains(index, lng, lat):
    for position in index.candidates(lng, lat):
        shape = index.shapes[position]
        if shape_contains(shape, lng, lat):
            return True
    return False


def main():
    district = ShapeIndex()
    district.add_file(DISTRICT_BOUNDARY_PATH, "DISTRICT")

    zones = ShapeIndex()
    zones.add_file(RESPONSE_ZONES_PATH, "zone")

    addresses = json.loads(ADDRESSES_PATH.read_text(encoding="utf-8"))
    neighborhoods = addresses.get("neighborhoods") or []
    rows = addresses.get("addresses") or []

    points_by_name = defaultdict(list)
    for row in rows:
        neighborhood_id = row[4]
        if not isinstance(neighborhood_id, int) or neighborhood_id < 0 or neighborhood_id >= len(neighborhoods):
            continue
        key = normalize_neighborhood(neighborhoods[neighborhood_id])
        if not key:
            continue
        lng = float(row[7])
        lat = float(row[6])
        if contains(district, lng, lat):
            points_by_name[key].append((lng, lat))

    mapping = json.loads(ZONE_NEIGHBORHOODS_PATH.read_text(encoding="utf-8"))
    added = []
    for key in sorted(points_by_name):
        if key in mapping:
            continue
        inside_points = points_by_name[key]
        if not inside_points:
            continue
        found = set()
        unassigned = False
        for lng, lat in inside_points:
            point_zones = set()
            for position in zones.candidates(lng, lat):
                shape = zones.shapes[position]
                if shape_contains(shape, lng, lat):
                    point_zones.add(int(shape[0]))
            if not point_zones:
                unassigned = True
            found.update(point_zones)
        if len(found) == 1 and not unassigned:
            mapping[key] = next(iter(found))
            added.append((key, mapping[key]))

    ordered = {key: mapping[key] for key in sorted(mapping)}
    text = json.dumps(ordered, ensure_ascii=False, indent=2) + "\n"
    ZONE_NEIGHBORHOODS_PATH.write_text(text.replace("\n", "\r\n"), encoding="utf-8", newline="")

    unassigned = sorted(key for key in points_by_name if key not in mapping)
    print(f"Added {len(added)} neighborhood zone assignments:")
    for key, zone in added:
        print(f"  {key}: {zone}")
    print(f"Keys in table: {len(ordered)}")
    print(f"Neighborhood names inside District 10 shown as unassigned: {len(unassigned)}")


if __name__ == "__main__":
    main()
