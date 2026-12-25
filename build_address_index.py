#!/usr/bin/env python3
"""Builds docs/addresses.json, the address index the website looks addresses up in.

Pipeline (run both steps after changing address data):

    python3 fetch_address.py         # data/addresses_d10.geojson  (raw OSM pull)
    python3 build_address_index.py   # docs/addresses.json         (what the site loads)

The index keeps every District 10 address point once, plus the neighborhood and
CalFire severity zone that point falls inside. Strings are interned and each
address is a short row array, so the browser parses a few megabytes instead of
tens of megabytes. The browser loads the file once and answers suggestions and
map clicks locally, so no external geocoder is involved at runtime.
"""

import gzip
import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
OUTPUT = DOCS / "addresses.json"
SOURCES = (ROOT / "data" / "addresses_d10.geojson", DOCS / "addresses_d10.geojson")
NEIGHBORHOOD_FILES = (DOCS / "specific_neighborhoods.geojson", DOCS / "neighborhoods.geojson")
FIRE_ZONE_FILE = DOCS / "fire_zones_d10.geojson"
FIRE_ZONE_FIELD = "FIREHAZARDSEVERITYZONE"

# Same precedence the site used when it tested polygons in the browser:
# the highest severity of every zone containing the point.
FIRE_ZONE_PRIORITY = {"NonWildland": 0, "Moderate": 1, "High": 2, "Very High": 3}
FIRE_ZONE_LABELS = {"NonWildland": "Non-Hazard"}

CITY = "San Jose"
STATE = "CA"

# Grid cell (~1.1 km) used only to narrow down which polygons a point can be in.
CELL_SIZE = 0.01


def _cell(value):
    return int(value // CELL_SIZE)


def _plain(text):
    """Lowercase and drop accents so "San José" matches "San Jose"."""
    decomposed = unicodedata.normalize("NFKD", str(text or ""))
    return "".join(char for char in decomposed if not unicodedata.combining(char)).strip().lower()


def house_number_sort_key(value):
    text = str(value or "").strip()
    match = re.match(r"\d+", text)
    number = int(match.group()) if match else 0
    return (number, text.casefold())


def in_district_city(value):
    """The source bounding box is a rectangle that reaches into Campbell and
    Los Gatos; those addresses are not District 10, so they are dropped."""
    city = _plain(value)
    return not city or city == _plain(CITY)


def polygons_of(geometry):
    kind = (geometry or {}).get("type")
    coordinates = (geometry or {}).get("coordinates") or []
    if kind == "Polygon":
        return [coordinates]
    if kind == "MultiPolygon":
        return list(coordinates)
    return []


def ring_bbox(ring):
    lngs = [point[0] for point in ring]
    lats = [point[1] for point in ring]
    return (min(lngs), min(lats), max(lngs), max(lats))


class Ring:
    """Ray-casting point-in-polygon with edges bucketed by latitude.

    Only edges that span the query latitude can cross the eastward ray, so
    testing that band alone gives exactly the same answer as walking every
    vertex - which matters because one CalFire ring has ~68,000 vertices.
    """

    __slots__ = ("bbox", "min_lat", "band_height", "bands")

    BANDS = 256

    def __init__(self, ring):
        self.bbox = ring_bbox(ring)
        min_lng, min_lat, max_lng, max_lat = self.bbox
        self.min_lat = min_lat
        span = max_lat - min_lat
        self.band_height = span / self.BANDS if span > 0 else 1.0

        bands = [[] for _ in range(self.BANDS)]
        previous = ring[-1]
        for current in ring:
            x1, y1 = previous
            x2, y2 = current
            previous = current
            low, high = (y1, y2) if y1 <= y2 else (y2, y1)
            for index in range(self.band(low), self.band(high) + 1):
                bands[index].append((x1, y1, x2, y2))
        self.bands = bands

    def band(self, lat):
        index = int((lat - self.min_lat) / self.band_height)
        if index < 0:
            return 0
        if index >= self.BANDS:
            return self.BANDS - 1
        return index

    def contains(self, lng, lat):
        min_lng, min_lat, max_lng, max_lat = self.bbox
        if lng < min_lng or lng > max_lng or lat < min_lat or lat > max_lat:
            return False

        inside = False
        for x1, y1, x2, y2 in self.bands[self.band(lat)]:
            if (y1 > lat) != (y2 > lat) and lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
                inside = not inside
        return inside


def shape_contains(shape, lng, lat):
    _, rings, (min_lng, min_lat, max_lng, max_lat) = shape
    if lng < min_lng or lng > max_lng or lat < min_lat or lat > max_lat:
        return False
    if not rings[0].contains(lng, lat):
        return False
    return not any(hole.contains(lng, lat) for hole in rings[1:])


class ShapeIndex:
    """Point-in-polygon lookup for one or more GeoJSON layers."""

    def __init__(self):
        self.shapes = []
        self.cells = {}

    def add_file(self, path, field="NAME"):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        for feature in data.get("features") or []:
            name = (feature.get("properties") or {}).get(field)
            if name:
                self.add(str(name), feature.get("geometry") or {})

    def add(self, name, geometry):
        for polygon in polygons_of(geometry):
            if not polygon or len(polygon[0]) < 3:
                continue
            rings = [Ring(polygon[0])]
            rings.extend(Ring(hole) for hole in polygon[1:] if len(hole) >= 3)
            bbox = rings[0].bbox
            position = len(self.shapes)
            self.shapes.append((name, rings, bbox))
            for column in range(_cell(bbox[0]), _cell(bbox[2]) + 1):
                for row in range(_cell(bbox[1]), _cell(bbox[3]) + 1):
                    self.cells.setdefault((column, row), []).append(position)

    def candidates(self, lng, lat):
        return self.cells.get((_cell(lng), _cell(lat)), ())

    def first(self, lng, lat):
        """First layer/shape containing the point, in file order (neighborhoods)."""
        for position in self.candidates(lng, lat):
            if shape_contains(self.shapes[position], lng, lat):
                return self.shapes[position][0]
        return None

    def highest(self, lng, lat):
        """Most severe zone containing the point (fire hazard severity)."""
        best = None
        best_priority = -1
        for position in self.candidates(lng, lat):
            shape = self.shapes[position]
            if not shape_contains(shape, lng, lat):
                continue
            priority = FIRE_ZONE_PRIORITY.get(shape[0], 0)
            if priority > best_priority:
                best_priority = priority
                best = shape[0]
        if best is None:
            return None
        return FIRE_ZONE_LABELS.get(best, best)


class Registry:
    """Interns repeated strings (neighborhood names, zones, ZIP codes)."""

    def __init__(self):
        self.values = []
        self.positions = {}

    def id(self, value):
        if not value:
            return -1
        text = str(value).strip()
        if not text:
            return -1
        position = self.positions.get(text)
        if position is None:
            position = len(self.values)
            self.values.append(text)
            self.positions[text] = position
        return position


def load_source():
    for path in SOURCES:
        if path.exists():
            return path
    raise SystemExit(
        "No address source found. Run `python3 fetch_address.py` first "
        "(it writes data/addresses_d10.geojson)."
    )


def main():
    started = time.perf_counter()
    source = load_source()
    features = (json.loads(source.read_text(encoding="utf-8")).get("features") or [])

    neighborhoods = ShapeIndex()
    for path in NEIGHBORHOOD_FILES:
        neighborhoods.add_file(path)

    fire_zones = ShapeIndex()
    fire_zones.add_file(FIRE_ZONE_FILE, FIRE_ZONE_FIELD)

    addresses = []
    skipped_city = 0

    for feature in features:
        properties = feature.get("properties") or {}
        geometry = feature.get("geometry") or {}
        coordinates = geometry.get("coordinates")

        number = str(properties.get("housenumber") or "").strip()
        street = str(properties.get("street") or "").strip()
        if not number or not street or not isinstance(coordinates, list) or len(coordinates) < 2:
            continue
        if not in_district_city(properties.get("city")):
            skipped_city += 1
            continue

        lng = float(coordinates[0])
        lat = float(coordinates[1])

        unit = str(properties.get("unit") or "").strip()
        postcode = str(properties.get("postcode") or "").strip()
        addresses.append({
            "house_number": number,
            "street": street,
            "unit": unit or None,
            "city": CITY,
            "state": STATE,
            "postcode": postcode or None,
            "neighborhood": neighborhoods.first(lng, lat),
            "fire_zone": fire_zones.highest(lng, lat),
            "latitude": lat,
            "longitude": lng,
        })

    addresses.sort(key=lambda address: (
        house_number_sort_key(address["house_number"]),
        address["street"].casefold(),
        address["unit"].casefold() if address["unit"] else "",
    ))

    streets = Registry()
    postcodes = Registry()
    neighborhoods = Registry()
    fire_zones = Registry()
    rows = [
        [
            address["house_number"],
            streets.id(address["street"]),
            address["unit"],
            postcodes.id(address["postcode"]),
            neighborhoods.id(address["neighborhood"]),
            fire_zones.id(address["fire_zone"]),
            address["latitude"],
            address["longitude"],
        ]
        for address in addresses
    ]

    payload = {
        "version": 2,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "OpenStreetMap via Overpass API",
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "city": CITY,
        "state": STATE,
        "address_count": len(addresses),
        "streets": streets.values,
        "postcodes": postcodes.values,
        "neighborhoods": neighborhoods.values,
        "fire_zones": fire_zones.values,
        "addresses": rows,
    }

    DOCS.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
    OUTPUT.write_text(text, encoding="utf-8")

    raw_bytes = len(text.encode("utf-8"))
    gzipped = len(gzip.compress(text.encode("utf-8"), 9))
    missing_nbhd = sum(address["neighborhood"] is None for address in addresses)
    missing_zone = sum(address["fire_zone"] is None for address in addresses)

    print(f"Source:  {source.relative_to(ROOT)} ({len(features)} features)")
    print(f"Addresses: {len(addresses)}")
    print(f"Skipped: {skipped_city} addresses outside {CITY}")
    print(f"Areas:   {len(neighborhoods.shapes)} neighborhood shapes")
    print(f"Missing: {missing_nbhd} points without a neighborhood, {missing_zone} without a zone")
    print(f"Output:  {OUTPUT.relative_to(ROOT)} - {raw_bytes / 1e6:.2f} MB, {gzipped / 1e6:.2f} MB gzipped")
    print(f"Built in {time.perf_counter() - started:.1f}s")


if __name__ == "__main__":
    main()
