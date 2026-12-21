import json
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent
CACHE_DIR = ROOT / "data"
OUTPUT = CACHE_DIR / "addresses_d10.geojson"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# (south, west, north, east), matching map.py's D10_BOUNDS
SOUTH, WEST, NORTH, EAST = 37.15, -121.97, 37.30, -121.72
PRIORITY = {"node": 0, "way": 1, "relation": 2}


def house_number_sort_key(value):
    text = str(value or "").strip()
    digits = ""
    for character in text:
        if not character.isdigit():
            break
        digits += character
    number = int(digits) if digits else 0
    return (number, text.casefold())


def main():
    bounds = f"{SOUTH},{WEST},{NORTH},{EAST}"
    query = f"""
    [out:json][timeout:180];
    (
      node["addr:housenumber"]["addr:street"]({bounds});
      way["addr:housenumber"]["addr:street"]({bounds});
      relation["addr:housenumber"]["addr:street"]({bounds});
    );
    out center tags;
    """

    response = requests.post(
        OVERPASS_URL,
        data={"data": query},
        headers={"User-Agent": "BuildSJ address dataset"},
        timeout=(15, 240),
    )
    response.raise_for_status()
    result = response.json()
    if not isinstance(result, dict) or not isinstance(result.get("elements"), list):
        raise ValueError("Unexpected response from the OpenStreetMap Overpass API.")

    addresses = {}
    for element in result["elements"]:
        tags = element.get("tags", {})
        number = tags.get("addr:housenumber")
        street = tags.get("addr:street")
        if not number or not street:
            continue

        if element["type"] == "node":
            longitude, latitude = element.get("lon"), element.get("lat")
        else:
            center = element.get("center", {})
            longitude, latitude = center.get("lon"), center.get("lat")

        if longitude is None or latitude is None:
            raise ValueError(f"OSM element {element.get('id')} has no coordinates.")

        unit = tags.get("addr:unit")
        locality = tags.get("addr:city") or tags.get("addr:suburb")
        label = f"{number} {street}"
        if unit:
            label += f", {unit}"
        if locality:
            label += f", {locality}"
        if tags.get("addr:postcode"):
            label += f" {tags['addr:postcode']}"

        feature = {
            "type": "Feature",
            "geometry": {
                "type": "Point",
                "coordinates": [longitude, latitude],
            },
            "properties": {
                "label": label,
                "housenumber": number,
                "street": street,
                "unit": unit,
                "city": tags.get("addr:city"),
                "suburb": tags.get("addr:suburb"),
                "postcode": tags.get("addr:postcode"),
                "osm_type": element["type"],
                "osm_id": element["id"],
            },
        }

        key = (number.casefold(), street.casefold(), (unit or "").casefold())
        previous = addresses.get(key)
        if previous is None or PRIORITY[element["type"]] < PRIORITY[
            previous["properties"]["osm_type"]
        ]:
            addresses[key] = feature

    features = sorted(
        addresses.values(),
        key=lambda f: (
            house_number_sort_key(f["properties"]["housenumber"]),
            f["properties"]["street"].casefold(),
        ),
    )
    data = {
        "type": "FeatureCollection",
        "source": "OpenStreetMap via Overpass API",
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "features": features,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Saved {len(features)} addresses to {OUTPUT}")


if __name__ == "__main__":
    main()