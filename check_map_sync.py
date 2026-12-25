# Checks that docs/map.html matches map.py and that CSP hashes cover inline scripts.
# Run: python check_map_sync.py

import ast
import base64
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
MAP_HTML_PATH = DOCS / "map.html"
MAP_PY_PATH = ROOT / "map.py"
VERCEL_JSON_PATH = ROOT / "vercel.json"
ZONE_NEIGHBORHOODS_PATH = DOCS / "response_zone_neighborhoods.json"

MAP_CONSTANTS = (
    "TITLE_HTML",
    "LEGEND_HTML",
    "TOP_NEIGHBORHOODS_HTML",
    "MAP_ERROR_HTML",
    "MAP_ERROR_SCRIPT",
)

LOCAL_ASSETS = (
    "website.css",
    "motion-effects.css",
    "motion-effects.js",
    "address-lookup.js",
    "address-storage.js",
    "map-address.js",
    "map-legend.js",
    "local-house-marker.js",
    "supabase-client.js",
)

CSP_HEADERS = (
    "Content-Security-Policy",
    "Content-Security-Policy-Report-Only",
)

SCRIPT_RE = re.compile(r"<script\b([^>]*)>(.*?)</script\s*>", re.IGNORECASE | re.DOTALL)
TAG_REF_RE = re.compile(r"(?:href|src)\s*=\s*[\"']([^\"']+)[\"']", re.IGNORECASE)
TYPE_RE = re.compile(r"type\s*=\s*[\"']?([^\"'\s>]+)", re.IGNORECASE)
SRC_RE = re.compile(r"\bsrc\s*=", re.IGNORECASE)


def read_text(path):
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def map_py_constants(source):
    constants = {}
    tree = ast.parse(source)
    for node in tree.body:
        if (
            isinstance(node, ast.Assign)
            and len(node.targets) == 1
            and isinstance(node.targets[0], ast.Name)
        ):
            try:
                constants[node.targets[0].id] = ast.literal_eval(node.value)
            except (ValueError, SyntaxError):
                pass
    return constants


def tag_refs(text):
    refs = {}
    for raw in TAG_REF_RE.findall(text):
        value = raw.strip()
        if value.startswith(("http:", "https:", "//", "data:", "mailto:", "tel:", "#")):
            continue
        name, _, query = value.partition("?")
        asset = name.split("/")[-1]
        if asset not in LOCAL_ASSETS:
            continue
        version_match = re.match(r"v=(\d+)", query)
        version = version_match.group(1) if version_match else None
        refs.setdefault(asset, set()).add(version)
    return refs


def inline_script_hashes(html):
    hashes = []
    for match in SCRIPT_RE.finditer(html):
        attrs, body = match.groups()
        if SRC_RE.search(attrs):
            continue
        type_match = TYPE_RE.search(attrs)
        if type_match and type_match.group(1).lower() not in (
            "text/javascript",
            "application/javascript",
            "module",
        ):
            continue
        if not body.strip():
            continue
        digest = base64.b64encode(hashlib.sha256(body.encode("utf-8")).digest()).decode("ascii")
        hashes.append((digest, body))
    return hashes


def csp_values(vercel):
    values = {}
    for group in vercel.get("headers", []):
        for header in group.get("headers", []):
            if header.get("key") in CSP_HEADERS:
                values[header["key"]] = header.get("value", "")
    return values


def main():
    errors = []
    map_html = read_text(MAP_HTML_PATH)
    map_py = read_text(MAP_PY_PATH)
    constants = map_py_constants(map_py)

    for name in MAP_CONSTANTS:
        value = constants.get(name)
        if not isinstance(value, str) or not value.strip():
            errors.append(f"map.py: {name} is missing or empty.")
        elif value.strip() not in map_html:
            errors.append(f"docs/map.html does not match map.py {name}.")

    expected_zones = json.loads(read_text(ZONE_NEIGHBORHOODS_PATH))
    zone_match = re.search(r"const zoneNeighborhoods = (\{.*?\});", map_html, re.DOTALL)
    if not zone_match:
        errors.append("docs/map.html: zoneNeighborhoods table not found.")
    else:
        try:
            actual_zones = json.loads(zone_match.group(1))
            if actual_zones != expected_zones:
                errors.append(
                    "docs/map.html zoneNeighborhoods does not match "
                    "docs/response_zone_neighborhoods.json."
                )
        except json.JSONDecodeError as error:
            errors.append(f"docs/map.html: zoneNeighborhoods is not valid JSON ({error}).")

    colors_match = re.search(r"const zoneColors = (\[.*?\]);", map_html, re.DOTALL)
    expected_colors = constants.get("RESPONSE_ZONE_COLORS")
    if not colors_match:
        errors.append("docs/map.html: zoneColors list not found.")
    else:
        try:
            actual_colors = json.loads(colors_match.group(1))
            if actual_colors != expected_colors:
                errors.append("docs/map.html zoneColors does not match map.py RESPONSE_ZONE_COLORS.")
        except json.JSONDecodeError as error:
            errors.append(f"docs/map.html: zoneColors is not valid JSON ({error}).")

    py_refs = tag_refs(map_py)
    for match in re.finditer(r"\"website\.css\?v=(\d+)\"", map_py):
        py_refs.setdefault("website.css", set()).add(match.group(1))
    html_refs = tag_refs(map_html)
    for asset in sorted(set(py_refs) | set(html_refs)):
        py_versions = py_refs.get(asset)
        html_versions = html_refs.get(asset)
        if not py_versions:
            errors.append(f"docs/map.html references {asset}, but map.py does not.")
        elif not html_versions:
            errors.append(f"map.py references {asset}, but docs/map.html does not.")
        elif py_versions != html_versions:
            errors.append(
                f"{asset} version differs: map.py={sorted(str(v) for v in py_versions)} "
                f"docs/map.html={sorted(str(v) for v in html_versions)}"
            )

    index_path = DOCS / "index.html"
    if index_path.exists():
        index_html = read_text(index_path)
        map_version = re.search(r"website\.css\?v=(\d+)", map_html)
        index_version = re.search(r"website\.css\?v=(\d+)", index_html)
        if map_version and index_version and map_version.group(1) != index_version.group(1):
            errors.append(
                f"docs/index.html website.css?v={index_version.group(1)} does not match "
                f"docs/map.html website.css?v={map_version.group(1)}."
            )

    vercel = json.loads(read_text(VERCEL_JSON_PATH))
    policies = csp_values(vercel)
    for header in CSP_HEADERS:
        if header not in policies:
            errors.append(f"vercel.json: {header} header is missing.")
    if all(header in policies for header in CSP_HEADERS):
        for html_path in sorted(DOCS.glob("*.html")):
            html = read_text(html_path)
            for digest, body in inline_script_hashes(html):
                token = f"'sha256-{digest}'"
                missing = [
                    header for header in CSP_HEADERS if token not in policies[header]
                ]
                if missing:
                    preview = " ".join(body.split())[:60]
                    errors.append(
                        f"docs/{html_path.name}: inline script hash {token} is missing "
                        f"from {', '.join(missing)} ({preview!r})."
                    )

    if errors:
        print("Map sync check failed:")
        for error in errors:
            print(f" - {error}")
        sys.exit(1)

    print("Map sync and CSP hash checks passed.")


if __name__ == "__main__":
    main()
