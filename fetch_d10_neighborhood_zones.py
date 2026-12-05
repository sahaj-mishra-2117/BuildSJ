import json
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "docs" / "official_neighborhood_zones.geojson"
SOURCE_URL = (
    "https://www.google.com/maps/d/kml"
    "?mid=1i42wo50aqNLOdvxXQSgE__udbep49R4&forcekml=1"
)
SOURCE_MAP_URL = (
    "https://www.google.com/maps/d/u/0/viewer"
    "?mid=1i42wo50aqNLOdvxXQSgE__udbep49R4"
)
NAMESPACE = {"kml": "http://www.opengis.net/kml/2.2"}
INCLUDED_LAYERS = {"Neighborhoods", "Neighborhoods - Overlapping ones"}


def _ring_coordinates(boundary):
    coordinates = boundary.findtext(
        "kml:LinearRing/kml:coordinates", default="", namespaces=NAMESPACE
    )
    ring = []
    for point in coordinates.split():
        values = point.split(",")
        if len(values) < 2:
            raise ValueError("A KML boundary contains an invalid coordinate.")
        ring.append([float(values[0]), float(values[1])])
    if len(ring) < 4 or ring[0] != ring[-1]:
        raise ValueError("A KML boundary must be a closed ring with at least four points.")
    return ring


def _polygon_coordinates(polygon):
    outer = polygon.find("kml:outerBoundaryIs", NAMESPACE)
    if outer is None:
        raise ValueError("A KML polygon is missing its outer boundary.")
    rings = [_ring_coordinates(outer)]
    for inner in polygon.findall("kml:innerBoundaryIs", NAMESPACE):
        rings.append(_ring_coordinates(inner))
    return rings


def _feature(placemark, layer_name):
    name = placemark.findtext("kml:name", default="", namespaces=NAMESPACE).strip()
    polygons = [
        _polygon_coordinates(polygon)
        for polygon in placemark.findall(".//kml:Polygon", NAMESPACE)
    ]
    if not name or not polygons:
        raise ValueError("A neighborhood placemark is missing its name or polygon.")

    if len(polygons) == 1:
        geometry = {"type": "Polygon", "coordinates": polygons[0]}
    else:
        geometry = {"type": "MultiPolygon", "coordinates": polygons}

    return {
        "type": "Feature",
        "properties": {"NAME": name, "LAYER": layer_name},
        "geometry": geometry,
    }


def main():
    with urllib.request.urlopen(SOURCE_URL, timeout=30) as response:
        root = ET.fromstring(response.read())

    document = root.find("kml:Document", NAMESPACE)
    if document is None:
        raise ValueError("The Google My Maps export has no KML document.")

    features = []
    found_layers = set()
    for folder in document.findall("kml:Folder", NAMESPACE):
        layer_name = folder.findtext(
            "kml:name", default="", namespaces=NAMESPACE
        ).strip()
        if layer_name not in INCLUDED_LAYERS:
            continue
        found_layers.add(layer_name)
        for placemark in folder.findall("kml:Placemark", NAMESPACE):
            features.append(_feature(placemark, layer_name))

    if found_layers != INCLUDED_LAYERS:
        missing_layers = sorted(INCLUDED_LAYERS - found_layers)
        raise ValueError(f"The map export is missing layers: {missing_layers}")
    if not features:
        raise ValueError("The map export contains no neighborhood areas.")

    data = {
        "type": "FeatureCollection",
        "source": SOURCE_MAP_URL,
        "note": (
            "Neighborhood and overlapping-area boundaries from the official "
            "District 10 map. The separate District 10 outline is excluded."
        ),
        "features": features,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(features)} areas to {OUTPUT.relative_to(ROOT)}.")


if __name__ == "__main__":
    main()
