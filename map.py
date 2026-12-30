# Builds the District 10 wildfire hazard map and writes it to docs/map.html.

# IMPORTANT
# Run py .\map.py to generate the map

import colorsys
import json
import re
from pathlib import Path

import folium
# allows us to load in stuff to have interactive maps -> python database
from folium.plugins import Geocoder
from fetch_neighborhoods import get_filtered_neighborhoods

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
MAP_PATH = DOCS / "map.html"
# Pinned, self-hosted map libraries (see docs/vendor/).
LEAFLET_JS = "vendor/leaflet/leaflet.js"
LEAFLET_CSS = "vendor/leaflet/leaflet.css"
GEOCODER_JS = "vendor/leaflet-control-geocoder/Control.Geocoder.js"
GEOCODER_CSS = "vendor/leaflet-control-geocoder/Control.Geocoder.css"
FIRE_ZONES_PATH = DOCS / "fire_zones_d10.geojson"
# These 48 areas also define neighborhood assignments in the address index.
SPECIFIC_NEIGHBORHOODS_PATH = DOCS / "specific_neighborhoods.geojson"
OFFICIAL_NEIGHBORHOOD_ZONES_PATH = DOCS / "official_neighborhood_zones.geojson"
# The 10 proposed emergency response zones and their neighborhood assignments.
# Source: https://sanjose-district10-response-zones.sansfaith.chatgpt.site
RESPONSE_ZONES_PATH = DOCS / "response_zones_d10.geojson"
RESPONSE_ZONE_NEIGHBORHOODS_PATH = DOCS / "response_zone_neighborhoods.json"
RESPONSE_ZONE_COLORS = [
    "#167d83", "#4268af", "#a25529", "#7661a7", "#438443",
    "#b14c78", "#86721e", "#3c799c", "#b34750", "#4b6d38",
]
RESPONSE_ZONE_MEETINGS = {
    1: "Graystone Elementary School, 6982 Shearwater Dr.",
    2: "Williams Elementary School, 1150 Rajkovich Way",
    3: "Guadalupe Oak Grove Park, Vargas Dr. at Maracaibo Dr.",
    4: "Almaden Winery Park, 5730 Chambertin Dr.",
    5: "Cahalan Park, Pearwood Way & Cahalan Ave.",
    6: "Sakamoto Elementary School, 6280 Shadelands Dr.",
    7: "Earl Frost Elementary School, 530 Gettysburg Dr.",
    8: "La Colina Park, Ansdell Way & Los Pinos Way",
    9: "Santa Teresa Elementary School, 6200 Encinal Dr.",
    10: "Avenida Espana Park, Downs Dr. & N. Creek Dr.",
}

# District 10 covers south San Jose (Almaden / Blossom Valley / Santa Teresa).
# (south, west, north, east) - the map is held inside this box instead of the whole city.
D10_BOUNDS = (37.15, -121.97, 37.30, -121.72)
# How far past the district edge the user may pan. The extra room east/west keeps
# wide screens from showing empty space outside the bounds at the starting zoom.
PADDING_LAT = 0.02
PADDING_LON = 0.05

D10_CENTER = [
    (D10_BOUNDS[0] + D10_BOUNDS[2]) / 2,
    (D10_BOUNDS[1] + D10_BOUNDS[3]) / 2,
]
MAX_BOUNDS = [
    [D10_BOUNDS[0] - PADDING_LAT, D10_BOUNDS[1] - PADDING_LON],
    [D10_BOUNDS[2] + PADDING_LAT, D10_BOUNDS[3] + PADDING_LON],
]


# Define the field and color mapping for fire hazard severity zones
FIELD = "FIREHAZARDSEVERITYZONE"

# CalFire calls this zone "NonWildland"; the map shows it as "Non-Hazard".
# Calm -> severe, with the opacity each zone is drawn at.
# Non-Hazard is almost transparent so it reads as "no hazard" instead of greying out the map.
ZONE_LABELS = {"NonWildland": "Non-Hazard"}
fire_colors = {
    "Non-Hazard": ("#9aa5b1", 0.06),
    "Moderate": ("#e0a300", 0.28),
    "High": ("#ef6c1a", 0.34),
    "Very High": ("#c1121f", 0.40),
}
FALLBACK_COLOR = ("#9aa5b1", 0.06)  # used if a zone shows up with a value we don't know


# Rounds coordinates so the page carries far less geometry data (5 decimals ~= 1 meter).
def _round_coords(coords, digits=5):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], digits), round(coords[1], digits)]
    return [_round_coords(part, digits) for part in coords]


def load_fire_zones(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    for feature in data.get("features", []):
        properties = feature.get("properties") or {}
        zone = properties.get(FIELD)
        if zone in ZONE_LABELS:
            properties[FIELD] = ZONE_LABELS[zone]
        geometry = feature.get("geometry") or {}
        if "coordinates" in geometry:
            geometry["coordinates"] = _round_coords(geometry["coordinates"])
    return data


# Function to define the style for each fire hazard zone on the map
def map_style(feature):
    level = feature["properties"].get(FIELD)
    color, fill_opacity = fire_colors.get(level, FALLBACK_COLOR)
    return {
        "fillColor": color,
        "color": color,
        "weight": 0.6,
        "opacity": 0.55,
        "fillOpacity": fill_opacity,
        "lineJoin": "round",
        "lineCap": "round",
    }


# Brighter, thicker version of a zone while the cursor is over it.
def map_highlight(feature):
    style = map_style(feature)
    style.update({
        "weight": 2,
        "opacity": 1,
        "fillOpacity": min(style["fillOpacity"] + 0.22, 0.7),
    })
    return style


# Each neighborhood gets its own boundary color so the three are easy to tell apart.
# The display name is changed here only; neighborhoods.geojson keeps its source names.
NEIGHBORHOOD_LABELS = {"Almaden Valley": "Greater Almaden Valley"}
NEIGHBORHOOD_COLORS = {
    "Greater Almaden Valley": "#000000",  # black
    "Santa Teresa": "#000080",            # navy blue
    "Blossom Valley": "#006400",          # dark green
}
NEIGHBORHOOD_FALLBACK_COLOR = "#000000"


# Load the three broad neighborhoods and swap in the display name for Almaden.
def load_neighborhoods():
    hoods = get_filtered_neighborhoods(["Santa Teresa", "Blossom Valley", "Almaden Valley"])
    for feature in hoods.get("features", []):
        properties = feature.get("properties") or {}
        name = properties.get("NAME")
        if name in NEIGHBORHOOD_LABELS:
            properties["NAME"] = NEIGHBORHOOD_LABELS[name]
    return hoods


def _neighborhood_color(feature):
    return NEIGHBORHOOD_COLORS.get(
        feature["properties"].get("NAME"), NEIGHBORHOOD_FALLBACK_COLOR
    )


def neighborhood_halo_style(feature):
    return {
            "color": "#ffffff",
            "weight": 8,
            "opacity": 0.9,
            "fill": False,
            "lineCap": "round",
            "lineJoin": "round"
            }


def neighborhood_style(feature):
    return {"color": _neighborhood_color(feature), "weight": 4, "opacity": 0.95, "fill": False,
            "dashArray": "", "lineCap": "round", "lineJoin": "round"}


def neighborhood_highlight(feature):
    return {"color": _neighborhood_color(feature), "weight": 6, "opacity": 1}


# Pick a different, readable boundary color for each specific neighborhood.
def _distinct_colors(count):
    colors = []
    for index in range(count):
        # Golden-angle hues keep consecutive entries far apart on the color wheel;
        # alternating lightness keeps similar hues from looking the same.
        hue = ((index * 137.508) % 360) / 360
        lightness = 0.30 if index % 2 == 0 else 0.40
        red, green, blue = colorsys.hls_to_rgb(hue, lightness, 0.85)
        colors.append(f"#{round(red * 255):02x}{round(green * 255):02x}{round(blue * 255):02x}")
    return colors


# Google My Maps names end in "NA" / "NAC" (neighborhood association).
# Strip that suffix for the tooltip only; NAME stays the key for colors and styling.
def _display_name(name):
    return re.sub(r"\s+N\.?A\.?C?\.?$", "", name, flags=re.IGNORECASE).strip()


# Read official map areas, but only allow existing address-assignment areas to
# receive checklist progress shading.
def load_official_neighborhood_zones():
    assigned_data = json.loads(SPECIFIC_NEIGHBORHOODS_PATH.read_text(encoding="utf-8"))
    assigned_features = assigned_data.get("features", [])
    assigned_names = {
        (feature.get("properties") or {}).get("NAME")
        for feature in assigned_features
    }
    assigned_order = {
        (feature.get("properties") or {}).get("NAME"): index
        for index, feature in enumerate(assigned_features)
    }

    data = json.loads(OFFICIAL_NEIGHBORHOOD_ZONES_PATH.read_text(encoding="utf-8"))
    features = data.get("features")
    if not isinstance(features, list) or not features:
        raise ValueError(
            f"{OFFICIAL_NEIGHBORHOOD_ZONES_PATH} must contain neighborhood features"
        )

    for feature, color in zip(features, _distinct_colors(len(features))):
        properties = feature.setdefault("properties", {})
        name = properties.get("NAME", "")
        progress_tracked = name in assigned_names
        properties["COLOR"] = color
        properties["LABEL"] = _display_name(name)
        properties["PROGRESS_TRACKED"] = progress_tracked
        properties["COMPLETION_RATE"] = (
            "Not enough data" if progress_tracked else "Reference boundary only"
        )
    # Draw reference areas first and assigned areas in reverse lookup order, so
    # the topmost tooltip matches ShapeIndex.first() for overlapping polygons.
    features.sort(
        key=lambda feature: (
            1 if feature["properties"]["PROGRESS_TRACKED"] else 0,
            -assigned_order.get(feature["properties"].get("NAME"), -1),
        )
    )
    return data


# Thin white outline behind each specific boundary so it stays visible over the hazard colors.
def official_area_halo_style(feature):
    return {"color": "#ffffff", "weight": 4, "opacity": 0.75, "fill": False,
            "lineCap": "round", "lineJoin": "round"}


def official_area_style(feature):
    return {
        "color": feature["properties"]["COLOR"],
        "weight": 2,
        "opacity": 0.9,
        "fill": True,
        "fillColor": feature["properties"]["COLOR"],
        "fillOpacity": 0,
        "lineCap": "round",
        "lineJoin": "round",
    }


def official_area_highlight(feature):
    return {"color": feature["properties"]["COLOR"], "weight": 4, "opacity": 1}


# Load the 10 proposed emergency response zones and add labels for the map.
def load_response_zones():
    data = json.loads(RESPONSE_ZONES_PATH.read_text(encoding="utf-8"))
    features = data.get("features") or []
    if len(features) != 10:
        raise ValueError(f"{RESPONSE_ZONES_PATH} must contain 10 response zones")
    for feature in features:
        geometry = feature.get("geometry") or {}
        if "coordinates" in geometry:
            geometry["coordinates"] = _round_coords(geometry["coordinates"])
        properties = feature.setdefault("properties", {})
        zone = int(properties.get("zone"))
        properties["COLOR"] = RESPONSE_ZONE_COLORS[zone - 1]
        properties["ZONE"] = f"Zone {zone}"
        properties["RESIDENTS"] = f"About {properties.get('population_acs_2024', 0):,} residents"
        properties["MEETING_SPOT"] = RESPONSE_ZONE_MEETINGS.get(zone, "")
    return data


def response_zone_halo_style(feature):
    return {"color": "#ffffff", "weight": 5, "opacity": 0.7, "fill": False,
            "lineCap": "round", "lineJoin": "round"}


def response_zone_style(feature):
    color = feature["properties"]["COLOR"]
    return {
        "color": color,
        "weight": 2,
        "opacity": 0.95,
        "fill": True,
        "fillColor": color,
        "fillOpacity": 0.12,
        "lineCap": "round",
        "lineJoin": "round",
    }


def response_zone_highlight(feature):
    color = feature["properties"]["COLOR"]
    return {"color": color, "weight": 4, "opacity": 1, "fillOpacity": 0.3}


def load_response_zone_neighborhoods():
    return json.loads(RESPONSE_ZONE_NEIGHBORHOODS_PATH.read_text(encoding="utf-8"))


TITLE_HTML = """
<details class="map-title">
  <summary aria-label="Map information" title="Map information">i</summary>
  <div class="map-title-panel">
    <h1 class="visually-hidden">Emergency Map</h1>
    <h2>San Jose &middot; District 10</h2>
    <p>Wildfire hazard severity zones &middot; City of San Jose GIS (fetched 2026-11-07)</p>
  </div>
</details>
"""

LEGEND_HTML = """
<details class="map-legend">
  <summary><span class="map-legend-title">Wildfire hazard levels</span></summary>
  <ul>
    <li><span class="swatch" style="background:#c1121f"></span>Very High</li>
    <li><span class="swatch" style="background:#ef6c1a"></span>High</li>
    <li><span class="swatch" style="background:#e0a300"></span>Moderate</li>
    <li><span class="swatch" style="background:#9aa5b1"></span>Non-Hazard</li>
  </ul>
  <p class="map-legend-note"><a href="https://www.google.com/maps/d/u/0/viewer?mid=1i42wo50aqNLOdvxXQSgE__udbep49R4" target="_blank" rel="noopener noreferrer">Official D10 map</a></p>
</details>
<script src="map-legend.js?v=5"></script>
"""

TOP_NEIGHBORHOODS_HTML = """
<section class="map-top-neighborhoods" id="map-top-neighborhoods" aria-labelledby="map-top-neighborhoods-title">
  <div class="map-top-header">
    <h2 id="map-top-neighborhoods-title">Most completed checklists</h2>
    <button type="button" class="map-top-toggle" aria-expanded="true" aria-controls="map-top-body" aria-label="Hide completed checklists" title="Hide completed checklists">&minus;</button>
  </div>
  <div class="map-top-body" id="map-top-body">
    <div class="map-top-tabs" role="tablist" aria-label="Completed checklists by area">
      <button type="button" class="map-top-tab" role="tab" id="map-top-tab-neighborhoods" aria-controls="map-top-panel-neighborhoods" aria-selected="true" data-map-top-tab="neighborhoods">Neighborhoods</button>
      <button type="button" class="map-top-tab" role="tab" id="map-top-tab-zones" aria-controls="map-top-panel-zones" aria-selected="false" tabindex="-1" data-map-top-tab="zones">Zones</button>
    </div>
    <div class="map-top-panel" id="map-top-panel-neighborhoods" role="tabpanel" aria-labelledby="map-top-tab-neighborhoods" data-map-top-panel="neighborhoods">
      <ol class="map-top-list" data-map-top-list></ol>
      <p class="map-top-empty" data-map-top-empty>Loading&hellip;</p>
    </div>
    <div class="map-top-panel" id="map-top-panel-zones" role="tabpanel" aria-labelledby="map-top-tab-zones" data-map-top-panel="zones" hidden>
      <p class="map-top-total" data-map-zone-total hidden></p>
      <ol class="map-top-list" data-map-zone-list></ol>
      <p class="map-top-empty" data-map-zone-empty>Loading&hellip;</p>
    </div>
  </div>
</section>
"""

MAP_ERROR_HTML = """
<div id="map-load-error" class="map-load-error" role="alert" hidden>
  <p><strong>The map did not load.</strong></p>
  <p>Some map scripts could not load. Check your connection, then reload the page.</p>
  <button type="button" class="map-load-retry">Reload map</button>
</div>
"""

MAP_ERROR_SCRIPT = """<script>
(function () {
  var revealQueued = false;
  function revealMapError() {
    var box = document.getElementById("map-load-error");
    if (box) {
      box.hidden = false;
      var retry = box.querySelector(".map-load-retry");
      if (retry && !retry.dataset.bound) {
        retry.dataset.bound = "true";
        retry.addEventListener("click", function () { window.location.reload(); });
      }
    }
    document.querySelectorAll("[data-map-top-empty], [data-map-zone-empty]").forEach(function (el) {
      if (el.textContent.trim() === "Loading…") el.textContent = "Map unavailable.";
    });
  }
  function showMapError() {
    if (document.readyState === "loading") {
      if (revealQueued) return;
      revealQueued = true;
      document.addEventListener("DOMContentLoaded", revealMapError);
    } else {
      revealMapError();
    }
  }
  window.addEventListener("load", function () {
    window.setTimeout(function () {
      if (typeof L === "undefined" || !document.querySelector(".leaflet-container")) {
        showMapError();
      }
    }, 0);
  });
})();
</script>"""


# Function that holds main code (Used for error handling)
def main():
    try:
        # Create an open-source map centered on District 10.
        # tiles=None keeps folium from adding its own default basemap.
        sj_map = folium.Map(
            location=D10_CENTER,
            tiles=None,
            zoom_start=13,
            min_zoom=12,
            max_zoom=18,
            # Photon only accepts integer zoom bias parameters.
            zoom_snap=1,
            max_bounds=True,
            control_scale=True,
            prefer_canvas=True,     # canvas draws the large hazard polygons far more smoothly
        )

        # Load the pinned, self-hosted copies of Leaflet and its CSS.
        sj_map.default_js = [("leaflet", LEAFLET_JS)]
        sj_map.default_css = [("leaflet_css", LEAFLET_CSS)]

        # Creates tiles, which are the many small square images that the map will stitch together.
        #
        # CARTO made it so we need API keys 
        # use the standard OpenStreetMap tiles - are free and need no key
        #
        #  the openstreet map doesn't do well w/ too much traffic to the website so if it ever gets genuinely busy
        #  we should move to paid or self-hosted tiles
        #  Rules: https://operations.osmfoundation.org/policies/tiles/
        folium.TileLayer(
            tiles="https://tile.openstreetmap.org/{z}/{x}/{y}.png",
            attr='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            name="Base map",
            overlay=False,
            control=False,
            max_zoom=19,
        ).add_to(sj_map)

        # Keeping the map inside District 10, now and after any pan/zoom.
        sj_map.options["maxBounds"] = MAX_BOUNDS
        sj_map.options["maxBoundsViscosity"] = 1.0
        sj_map.options["minZoom"] = 11
        # Adding the search tool. address-lookup.js registers the "localindex"
        # provider, which searches docs/addresses.json in the browser instead of
        # calling a remote geocoder, so results stay inside District 10 and
        # always describe a real address rather than a shop or a street midpoint.
        geocoder = Geocoder(
            position="topright",
            provider="localindex",
            provider_options={},
            add_marker=True,
            zoom=15,
            suggestMinLength=3,
            suggestTimeout=150,
        )
        geocoder.default_js = [("Control.Geocoder.js", GEOCODER_JS)]
        geocoder.default_css = [
            ("Control.Geocoder.css", GEOCODER_CSS),
            ("website.css", "website.css?v=41"),
        ]
        geocoder.add_to(sj_map)

        # Add the fire hazard zones to the map
        fire_zone_layer = folium.GeoJson(
            load_fire_zones(FIRE_ZONES_PATH),
            name="CAL FIRE Hazard Zones",
            style_function=map_style,
            highlight_function=map_highlight,
            smooth_factor=1.2,
            tooltip=folium.GeoJsonTooltip(
                fields=[FIELD],
                aliases=["Fire hazard level: "],
                sticky=True,
                opacity=1,
            ),
        ).add_to(sj_map)

        # Keep the broader neighborhood outlines optional; official D10 areas are shown by default.
        hoods = load_neighborhoods()
        neighborhood_group = folium.FeatureGroup(name="General Neighborhoods", show=False).add_to(sj_map)

        folium.GeoJson(
            hoods, name="Neighborhood halo", style_function=neighborhood_halo_style,
            smooth_factor=1.5, control=False,
        ).add_to(neighborhood_group)

        general_boundary_layer = folium.GeoJson(
            hoods, name="Neighborhood boundaries", style_function=neighborhood_style,
            highlight_function=neighborhood_highlight, smooth_factor=1.5,
        ).add_to(neighborhood_group)

        # Show all official area outlines without changing address assignments.
        official_hoods = load_official_neighborhood_zones()
        official_group = folium.FeatureGroup(
            name="Official D10 Neighborhoods"
        ).add_to(sj_map)

        folium.GeoJson(
            official_hoods, name="Official area halo",
            style_function=official_area_halo_style,
            smooth_factor=1.5, control=False,
        ).add_to(official_group)

        official_boundary_layer = folium.GeoJson(
            official_hoods, name="Official neighborhood boundaries",
            style_function=official_area_style,
            highlight_function=official_area_highlight, smooth_factor=1.5,
        ).add_to(official_group)

        # Optional layer with the 10 proposed emergency response zones.
        response_zones = load_response_zones()
        response_zone_group = folium.FeatureGroup(
            name="Response Zones (10)", show=False
        ).add_to(sj_map)

        folium.GeoJson(
            response_zones, name="Response zone halo",
            style_function=response_zone_halo_style,
            smooth_factor=1.2, control=False,
        ).add_to(response_zone_group)

        folium.GeoJson(
            response_zones, name="Response zone boundaries",
            style_function=response_zone_style,
            highlight_function=response_zone_highlight,
            smooth_factor=1.2,
            tooltip=folium.GeoJsonTooltip(
                fields=["ZONE", "RESIDENTS", "MEETING_SPOT"],
                aliases=["", "", "Meeting spot: "],
                sticky=True,
                opacity=1,
            ),
        ).add_to(response_zone_group)

        for feature in response_zones.get("features", []):
            properties = feature["properties"]
            label_lat, label_lng = properties["label"]
            folium.Marker(
                location=[label_lat, label_lng],
                icon=folium.DivIcon(
                    html=f'<span class="response-zone-label" style="--zone-color: {properties["COLOR"]}">{properties["zone"]}</span>',
                    icon_size=(28, 28),
                    icon_anchor=(14, 14),
                    class_name="response-zone-marker",
                ),
                tooltip=f"{properties['ZONE']} · {properties['RESIDENTS']}",
                interactive=True,
            ).add_to(response_zone_group)

        # Frame the district itself rather than a city-wide view.
        sj_map.fit_bounds(
            [[D10_BOUNDS[0], D10_BOUNDS[1]], [D10_BOUNDS[2], D10_BOUNDS[3]]],
            padding=(16, 16),
        )

        # Add site styles after the Leaflet plugins so map controls keep their theme.
        sj_map.get_root().header.add_child(
            folium.Element("<title>Emergency Map | Build SJ</title>")
        )
        sj_map.get_root().header.add_child(
            folium.Element(
                '<meta name="description" content="Interactive wildfire hazard severity map for San Jose District 10."/>'
            )
        )
        sj_map.get_root().header.add_child(
            folium.Element(
                '<link rel="preconnect" href="https://fonts.googleapis.com"/>'
                '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>'
                '<link rel="preload" href="https://fonts.gstatic.com/s/bitter/v42/rax8HiqOu8IVPmn7f4xpLjpSmw.woff2" as="font" type="font/woff2" crossorigin/>'
                '<link rel="preload" href="https://fonts.gstatic.com/s/sourcesans3/v20/nwpStKy2OAdR1K-IwhWudF-R3w8aZejf5Hc.woff2" as="font" type="font/woff2" crossorigin/>'
                '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bitter:wght@400;500;600;700&family=Source+Sans+3:wght@400;500;600;700;800&display=swap"/>'
            )
        )
        sj_map.get_root().header.add_child(
            folium.Element(
                '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0" integrity="sha384-xPlYsSCG/gQjLwknZeAPdZpraBh7KIZ+GVbdBo3yzz8sCINvO7Kj215CUGYANena" crossorigin="anonymous" defer></script>'
                '<script src="supabase-client.js" defer></script>'
                '<script src="address-lookup.js?v=8"></script>'
                '<script src="address-storage.js?v=3" defer></script>'
                '<script src="map-address.js?v=6" defer></script>'
                '<script src="local-house-marker.js?v=2" defer></script>'
                '<link rel="stylesheet" href="motion-effects.css?v=19"/>'
                '<script src="motion-effects.js?v=22" defer></script>'
            )
        )

        # Small floating cards so the map explains itself without a key sitting elsewhere.
        sj_map.get_root().html.add_child(folium.Element(TITLE_HTML))
        sj_map.get_root().html.add_child(folium.Element(LEGEND_HTML))
        sj_map.get_root().html.add_child(folium.Element(TOP_NEIGHBORHOODS_HTML))

        # Keep the layer list open on larger screens; mobile starts with compact controls.
        folium.LayerControl(position="topright", collapsed=False).add_to(sj_map)

        map_name = sj_map.get_name()
        sj_map.get_root().script.add_child(
            folium.Element(
                f"""
                document.addEventListener("DOMContentLoaded", function() {{
                    if (window.matchMedia("(max-width: 700px)").matches) {{
                        const legend = document.querySelector(".map-legend");
                        if (legend) legend.removeAttribute("open");
                    }}

                    const neighborhoodAreas = {official_boundary_layer.get_name()};
                    const normalizeNeighborhood = name =>
                        String(name || "").replace(/\\s+n\\.?a\\.?c?\\.?$/i, "").trim().toLowerCase();
                    const fireZones = {fire_zone_layer.get_name()};
                    const zoneNeighborhoods = {json.dumps(load_response_zone_neighborhoods())};
                    const zoneColors = {json.dumps(RESPONSE_ZONE_COLORS)};
                    const combinedTooltipLayers = [
                        [{general_boundary_layer.get_name()}, "NAME", "Neighborhood: ", false],
                        [neighborhoodAreas, "LABEL", "Neighborhood or area: ", true]
                    ];

                    function pointInRing(point, ring) {{
                        let inside = false;
                        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {{
                            const current = ring[i];
                            const previous = ring[j];
                            const crosses = (current[1] > point.lat) !== (previous[1] > point.lat) &&
                                point.lng < (previous[0] - current[0]) *
                                    (point.lat - current[1]) / (previous[1] - current[1]) +
                                    current[0];
                            if (crosses) inside = !inside;
                        }}
                        return inside;
                    }}

                    function pointInPolygon(point, rings) {{
                        if (!rings.length || !pointInRing(point, rings[0])) return false;
                        return !rings.slice(1).some(ring => pointInRing(point, ring));
                    }}

                    function geometryContainsPoint(point, geometry) {{
                        if (geometry.type === "Polygon") {{
                            return pointInPolygon(point, geometry.coordinates);
                        }}
                        if (geometry.type === "MultiPolygon") {{
                            return geometry.coordinates.some(polygon =>
                                pointInPolygon(point, polygon)
                            );
                        }}
                        return false;
                    }}

                    function fireZoneAt(point) {{
                        const match = fireZones.getLayers().find(layer =>
                            layer.feature &&
                            layer.getBounds().contains(point) &&
                            geometryContainsPoint(point, layer.feature.geometry)
                        );
                        const properties = match && match.feature.properties || {{}};
                        return properties[{json.dumps(FIELD)}] || "No mapped zone";
                    }}

                    function escapeTooltipValue(value) {{
                        return String(value == null ? "" : value)
                            .replace(/&/g, "&amp;")
                            .replace(/</g, "&lt;")
                            .replace(/>/g, "&gt;")
                            .replace(/"/g, "&quot;")
                            .replace(/'/g, "&#39;");
                    }}

                    function tooltipRow(label, value) {{
                        return "<tr><th>" + escapeTooltipValue(label) + "</th><td>" +
                            escapeTooltipValue(value) + "</td></tr>";
                    }}

                    combinedTooltipLayers.forEach(function(config) {{
                        config[0].eachLayer(function(layer) {{
                            layer.bindTooltip("", {{
                                sticky: true,
                                opacity: 1,
                                className: "foliumtooltip"
                            }});
                            function updateTooltip(event) {{
                                const properties = layer.feature.properties || {{}};
                                const rows = [
                                    tooltipRow(config[2], properties[config[1]]),
                                    tooltipRow("Fire zone: ", fireZoneAt(event.latlng))
                                ];
                                if (config[3]) {{
                                    rows.push(tooltipRow(
                                        "Average checklist progress: ",
                                        properties.COMPLETION_RATE
                                    ));
                                }}
                                layer.setTooltipContent(
                                    "<table><tbody>" + rows.join("") + "</tbody></table>"
                                );
                            }}
                            layer.on("mouseover", updateTooltip);
                            layer.on("mousemove", updateTooltip);
                        }});
                    }});

                    const completionStyle = function(feature) {{
                        const properties = feature && feature.properties || {{}};
                        const fillOpacity = Number.isFinite(properties.FILL_OPACITY)
                            ? properties.FILL_OPACITY
                            : 0;
                        return {{
                            color: properties.COLOR,
                            weight: 2,
                            opacity: 0.9,
                            fill: true,
                            fillColor: properties.COLOR,
                            fillOpacity: fillOpacity,
                            lineCap: "round",
                            lineJoin: "round"
                        }};
                    }};

                    neighborhoodAreas.options.style = completionStyle;

                    function getSupabaseClient() {{
                        try {{
                            return typeof supabaseClient === "undefined" ? null : supabaseClient;
                        }} catch (error) {{
                            return null;
                        }}
                    }}
                    const supabaseClientForMap = getSupabaseClient();

                    if (supabaseClientForMap) {{
                    supabaseClientForMap.rpc("get_neighborhood_checklist_completion_rates")
                        .then(function(result) {{
                            if (result.error) throw result.error;
                            if (!Array.isArray(result.data)) {{
                                throw new Error("Neighborhood completion rates were not returned.");
                            }}

                            const rates = new Map();
                            result.data.forEach(function(row) {{
                                const neighborhood = normalizeNeighborhood(row.neighborhood);
                                const rate = Number(row.completion_rate);
                                if (neighborhood && Number.isFinite(rate)) {{
                                    rates.set(neighborhood, Math.max(0, Math.min(100, rate)));
                                }}
                            }});

                            function applyCompletionRate(layer) {{
                                const feature = layer.feature;
                                const properties = feature && feature.properties;
                                if (properties && properties.NAME && properties.PROGRESS_TRACKED) {{
                                    const rate = rates.get(normalizeNeighborhood(properties.NAME));
                                    if (rate !== undefined) {{
                                        properties.COMPLETION_RATE = Math.round(rate) + "%";
                                    }}
                                }}
                                if (typeof layer.eachLayer === "function") {{
                                    layer.eachLayer(applyCompletionRate);
                                }}
                            }}

                            applyCompletionRate(neighborhoodAreas);
                        }})
                        .catch(function(error) {{
                            console.error(
                                "Could not load neighborhood checklist completion rates:",
                                error.message || error
                            );
                        }});
                    }} else {{
                        console.error("Could not load neighborhood checklist completion rates: Supabase is not available.");
                    }}

                    const topTabs = Array.from(document.querySelectorAll("[data-map-top-tab]"));
                    function selectTopTab(mode) {{
                        topTabs.forEach(function(tab) {{
                            const selected = tab.getAttribute("data-map-top-tab") === mode;
                            tab.setAttribute("aria-selected", String(selected));
                            tab.tabIndex = selected ? 0 : -1;
                            const panel = document.getElementById(tab.getAttribute("aria-controls"));
                            if (panel) panel.hidden = !selected;
                        }});
                    }}
                    topTabs.forEach(function(tab, index) {{
                        tab.addEventListener("click", function() {{
                            selectTopTab(tab.getAttribute("data-map-top-tab"));
                        }});
                        tab.addEventListener("keydown", function(event) {{
                            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                            event.preventDefault();
                            const offset = event.key === "ArrowRight" ? 1 : -1;
                            const next = topTabs[(index + offset + topTabs.length) % topTabs.length];
                            selectTopTab(next.getAttribute("data-map-top-tab"));
                            next.focus();
                        }});
                    }});

                    const topList = document.querySelector("[data-map-top-list]");
                    const topEmpty = document.querySelector("[data-map-top-empty]");
                    const zoneList = document.querySelector("[data-map-zone-list]");
                    const zoneEmpty = document.querySelector("[data-map-zone-empty]");
                    const zoneTotal = document.querySelector("[data-map-zone-total]");

                    const mapBarGroups = new WeakMap();
                    const MAP_BAR_INTRO_EASING = "cubic-bezier(0.2, 0.65, 0.3, 1)";
                    function createMapBarEase(x1, y1, x2, y2) {{
                        const cx = 3 * x1;
                        const bx = 3 * (x2 - x1) - cx;
                        const ax = 1 - cx - bx;
                        const cy = 3 * y1;
                        const by = 3 * (y2 - y1) - cy;
                        const ay = 1 - cy - by;
                        const sampleX = function(t) {{ return ((ax * t + bx) * t + cx) * t; }};
                        const sampleY = function(t) {{ return ((ay * t + by) * t + cy) * t; }};
                        const sampleDX = function(t) {{ return (3 * ax * t + 2 * bx) * t + cx; }};
                        return function(x) {{
                            if (x <= 0) return 0;
                            if (x >= 1) return 1;
                            let t = x;
                            for (let i = 0; i < 8; i += 1) {{
                                const dx = sampleX(t) - x;
                                if (Math.abs(dx) < 1e-6) break;
                                const d = sampleDX(t);
                                if (Math.abs(d) < 1e-6) break;
                                t -= dx / d;
                            }}
                            t = Math.max(0, Math.min(1, t));
                            if (Math.abs(sampleX(t) - x) > 1e-5) {{
                                let low = 0;
                                let high = 1;
                                for (let i = 0; i < 20; i += 1) {{
                                    const mid = (low + high) / 2;
                                    if (sampleX(mid) < x) low = mid; else high = mid;
                                }}
                                t = (low + high) / 2;
                            }}
                            return sampleY(t);
                        }};
                    }}
                    const mapBarIntroEase = createMapBarEase(0.2, 0.65, 0.3, 1);
                    function mapBarMotionAllowed() {{
                        return !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
                    }}
                    function revealMapBars(bars) {{
                        bars.forEach(function(item) {{
                            if (
                                typeof window.requestAnimationFrame !== "function" ||
                                typeof item.bar.animate !== "function" ||
                                !mapBarMotionAllowed()
                            ) {{
                                item.bar.style.transform = "scaleX(1)";
                                item.count.textContent = String(item.completed);
                                return;
                            }}
                            const animation = item.bar.animate(
                                [{{ transform: "scaleX(0)" }}, {{ transform: "scaleX(1)" }}],
                                {{ duration: 900, easing: MAP_BAR_INTRO_EASING, fill: "both" }}
                            );
                            const toCount = item.completed;
                            function finish() {{
                                animation.cancel();
                                item.bar.style.transform = "scaleX(1)";
                                item.count.textContent = String(toCount);
                            }}
                            function step() {{
                                if (!mapBarMotionAllowed()) {{
                                    finish();
                                    return;
                                }}
                                const current = typeof animation.currentTime === "number" ? animation.currentTime : 0;
                                const progress = Math.min(Math.max(current / 900, 0), 1);
                                const eased = mapBarIntroEase(progress);
                                item.count.textContent = String(Math.round(toCount * eased));
                                if (progress < 1) {{
                                    window.requestAnimationFrame(step);
                                }} else {{
                                    finish();
                                }}
                            }}
                            window.requestAnimationFrame(step);
                        }});
                    }}
                    const mapBarObserver = "IntersectionObserver" in window
                        ? new IntersectionObserver(function(entries) {{
                            entries.forEach(function(entry) {{
                                if (!entry.isIntersecting) return;
                                const group = mapBarGroups.get(entry.target);
                                if (!group) return;
                                mapBarObserver.unobserve(entry.target);
                                mapBarGroups.delete(entry.target);
                                revealMapBars(group.bars);
                            }});
                        }}, {{ threshold: 0.1 }})
                        : null;
                    function registerMapBar(list, bar, count, completed, width) {{
                        bar.style.width = width;
                        if (!mapBarMotionAllowed()) {{
                            bar.style.transform = "scaleX(1)";
                            count.textContent = String(completed);
                            return;
                        }}
                        bar.style.transform = "scaleX(0)";
                        count.textContent = "0";
                        let group = mapBarGroups.get(list);
                        if (!group) {{
                            group = {{ bars: [] }};
                            mapBarGroups.set(list, group);
                        }}
                        group.bars.push({{ bar: bar, count: count, completed: completed }});
                        if (mapBarObserver) {{
                            if (group.bars.length === 1) mapBarObserver.observe(list);
                        }} else if (group.bars.length === 1) {{
                            window.requestAnimationFrame(function() {{
                                const pending = mapBarGroups.get(list);
                                if (!pending) return;
                                mapBarGroups.delete(list);
                                revealMapBars(pending.bars);
                            }});
                        }}
                    }}

                    function renderZoneCounts(allRows) {{
                        if (!zoneList || !zoneEmpty) return;
                        const zoneCounts = Array.from({{ length: zoneColors.length }}, () => 0);
                        let unassignedCount = 0;
                        allRows.forEach(function(row) {{
                            const zone = zoneNeighborhoods[normalizeNeighborhood(row.name)];
                            if (zone >= 1 && zone <= zoneCounts.length) {{
                                zoneCounts[zone - 1] += row.completed;
                            }} else {{
                                unassignedCount += row.completed;
                            }}
                        }});
                        const total = zoneCounts.reduce(function(sum, value) {{ return sum + value; }}, unassignedCount);
                        zoneList.replaceChildren();
                        if (zoneTotal) {{
                            zoneTotal.textContent = total
                                ? "Total completed checklists: " + total
                                : "Total completed checklists: 0";
                            zoneTotal.hidden = false;
                        }}
                        if (!total) {{
                            zoneEmpty.textContent = "No completed checklists yet.";
                            zoneEmpty.hidden = false;
                            return;
                        }}
                        const highest = Math.max.apply(null, zoneCounts.concat(unassignedCount));
                        function appendZoneRow(label, completed, color) {{
                            const item = document.createElement("li");
                            item.className = "map-top-row";
                            item.setAttribute(
                                "aria-label",
                                label + ": " + completed + " completed " +
                                    (completed === 1 ? "checklist" : "checklists")
                            );
                            const swatch = document.createElement("span");
                            swatch.className = "map-top-zone-swatch";
                            swatch.style.background = color;
                            swatch.setAttribute("aria-hidden", "true");
                            const body = document.createElement("div");
                            body.className = "map-top-body";
                            const head = document.createElement("div");
                            head.className = "map-top-head";
                            const name = document.createElement("span");
                            name.className = "map-top-name";
                            name.textContent = label;
                            const count = document.createElement("strong");
                            count.className = "map-top-count";
                            count.textContent = String(completed);
                            head.append(name, count);
                            const track = document.createElement("div");
                            track.className = "map-top-track";
                            track.setAttribute("aria-hidden", "true");
                            const bar = document.createElement("span");
                            bar.className = "map-top-bar";
                            const barWidth = (highest > 0 ? Math.round((completed / highest) * 100) : 0) + "%";
                            bar.style.background = color;
                            track.appendChild(bar);
                            body.append(head, track);
                            item.append(swatch, body);
                            zoneList.appendChild(item);
                            registerMapBar(zoneList, bar, count, completed, barWidth);
                        }}
                        zoneCounts.forEach(function(completed, index) {{
                            appendZoneRow("Zone " + (index + 1), completed, zoneColors[index]);
                        }});
                        if (unassignedCount > 0) {{
                            appendZoneRow("Unassigned", unassignedCount, "#9aa5b1");
                        }}
                        zoneEmpty.hidden = true;
                    }}

                    if (supabaseClientForMap) {{
                    supabaseClientForMap.rpc("get_neighborhood_completed_checklist_counts")
                        .then(function(result) {{
                            if (result.error) throw result.error;
                            const mergedRows = new Map();
                            (Array.isArray(result.data) ? result.data : []).forEach(function(row) {{
                                const name = String(row.neighborhood || "").trim().replace(/\\s+n\\.?a\\.?c?\\.?$/i, "").trim();
                                const completed = Number(row.completed) || 0;
                                const key = normalizeNeighborhood(name);
                                if (!key || completed <= 0) return;
                                const existing = mergedRows.get(key);
                                if (existing) {{
                                    existing.completed += completed;
                                }} else {{
                                    mergedRows.set(key, {{ name: name, completed: completed }});
                                }}
                            }});
                            const allRows = Array.from(mergedRows.values());

                            // Darker fill for the neighborhood with the most completed
                            // checklists; neighborhoods with fewer get a lighter shade
                            // of the same border color.
                            const counts = new Map();
                            let highestCount = 0;
                            allRows.forEach(function(row) {{
                                const neighborhood = normalizeNeighborhood(row.name);
                                if (neighborhood) {{
                                    counts.set(neighborhood, row.completed);
                                    highestCount = Math.max(highestCount, row.completed);
                                }}
                            }});
                            const MIN_FILL_OPACITY = 0.06;
                            const MAX_FILL_OPACITY = 0.45;
                            function applyCompletedCounts(layer) {{
                                const feature = layer.feature;
                                const properties = feature && feature.properties;
                                if (properties && properties.NAME && properties.PROGRESS_TRACKED) {{
                                    const completed = counts.get(normalizeNeighborhood(properties.NAME)) || 0;
                                    properties.COMPLETED_COUNT = completed;
                                    properties.FILL_OPACITY = highestCount > 0 && completed > 0
                                        ? MIN_FILL_OPACITY +
                                            (completed / highestCount) * (MAX_FILL_OPACITY - MIN_FILL_OPACITY)
                                        : 0;
                                    layer.setStyle(completionStyle(feature));
                                }}
                                if (typeof layer.eachLayer === "function") {{
                                    layer.eachLayer(applyCompletedCounts);
                                }}
                            }}
                            applyCompletedCounts(neighborhoodAreas);
                            renderZoneCounts(allRows);

                            const rows = allRows
                                .sort(function(a, b) {{
                                    return b.completed - a.completed || a.name.localeCompare(b.name);
                                }})
                                .slice(0, 3);
                            if (!topList || !topEmpty) return;
                            topList.replaceChildren();
                            if (!rows.length) {{
                                topEmpty.textContent = "No completed checklists yet.";
                                topEmpty.hidden = false;
                                return;
                            }}
                            const highest = rows[0].completed;
                            rows.forEach(function(row, index) {{
                                const item = document.createElement("li");
                                item.className = "map-top-row";
                                item.setAttribute(
                                    "aria-label",
                                    "Rank " + (index + 1) + ", " + row.name + ": " + row.completed +
                                        " completed " + (row.completed === 1 ? "checklist" : "checklists")
                                );
                                const rank = document.createElement("span");
                                rank.className = "map-top-rank";
                                rank.setAttribute("aria-hidden", "true");
                                rank.textContent = String(index + 1);
                                const body = document.createElement("div");
                                body.className = "map-top-body";
                                const head = document.createElement("div");
                                head.className = "map-top-head";
                                const name = document.createElement("span");
                                name.className = "map-top-name";
                                name.textContent = row.name;
                                const count = document.createElement("strong");
                                count.className = "map-top-count";
                                count.textContent = String(row.completed);
                                head.append(name, count);
                                const track = document.createElement("div");
                                track.className = "map-top-track";
                                track.setAttribute("aria-hidden", "true");
                                const bar = document.createElement("span");
                                bar.className = "map-top-bar";
                                const barWidth = Math.round((row.completed / highest) * 100) + "%";
                                track.appendChild(bar);
                                body.append(head, track);
                                item.append(rank, body);
                                topList.appendChild(item);
                                registerMapBar(topList, bar, count, row.completed, barWidth);
                            }});
                            topEmpty.hidden = true;
                        }})
                        .catch(function(error) {{
                            console.error(
                                "Could not load top neighborhood checklist counts:",
                                error.message || error
                            );
                            if (topEmpty) {{
                                topEmpty.textContent = "Checklist totals are not available right now.";
                                topEmpty.hidden = false;
                            }}
                            if (zoneEmpty) {{
                                zoneEmpty.textContent = "Checklist totals are not available right now.";
                                zoneEmpty.hidden = false;
                            }}
                        }});
                    }} else {{
                        if (topEmpty) {{
                            topEmpty.textContent = "Checklist totals are not available right now.";
                            topEmpty.hidden = false;
                        }}
                        if (zoneEmpty) {{
                            zoneEmpty.textContent = "Checklist totals are not available right now.";
                            zoneEmpty.hidden = false;
                        }}
                    }}

                    {map_name}.on("popupopen", function(event) {{
                        const marker = event.popup._source;
                        if (!(marker instanceof L.Marker) || marker.options.isLocalHouseMarker) return;

                        const content = event.popup.getContent();
                        const rawAddress = typeof content === "string" ? content : content.textContent;
                        const address = rawAddress && rawAddress.replace(/^(\\d+[A-Za-z]?),\\s+/, "$1 ");
                        if (address) {{
                            if (address !== rawAddress) event.popup.setContent(address);
                            window.dispatchEvent(new CustomEvent("map-address-selected", {{
                                detail: {{
                                    address,
                                    coordinates: [marker.getLatLng().lng, marker.getLatLng().lat],
                                    marker
                                }}
                            }}));
                        }}
                    }});
                    const reduceMotion = window.matchMedia &&
                        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    function traceNeighborhood(layer) {{
                        if (!layer || !layer.feature) return;
                        const path = typeof layer.getElement === "function"
                            ? layer.getElement()
                            : layer._path;
                        if (!path || typeof path.getTotalLength !== "function") return;
                        if (path._outlineTrace) {{
                            path._outlineTrace.cancel();
                            path._outlineTrace = null;
                        }}
                        path.style.strokeDasharray = "";
                        path.style.strokeDashoffset = "";
                        if (reduceMotion) return;
                        const length = path.getTotalLength();
                        if (!length) return;
                        path.style.strokeDasharray = length + " " + length;
                        const animation = path.animate(
                            [
                                {{ strokeDashoffset: length }},
                                {{ strokeDashoffset: 0 }}
                            ],
                            {{ duration: 300, easing: "ease-out", fill: "both" }}
                        );
                        path._outlineTrace = animation;
                        animation.addEventListener("finish", function() {{
                            if (path._outlineTrace !== animation) return;
                            path._outlineTrace = null;
                            path.style.strokeDasharray = "";
                            path.style.strokeDashoffset = "";
                            animation.cancel();
                        }});
                    }}
                    const neighborhoodsByName = new Map();
                    neighborhoodAreas.eachLayer(function(layer) {{
                        const properties = layer.feature && layer.feature.properties;
                        if (!properties) return;
                        [properties.NAME, properties.LABEL].forEach(function(name) {{
                            const key = normalizeNeighborhood(name);
                            if (key && !neighborhoodsByName.has(key)) {{
                                neighborhoodsByName.set(key, layer);
                            }}
                        }});
                        layer.on("click", function() {{
                            traceNeighborhood(layer);
                        }});
                    }});
                    function neighborhoodAtPoint(latlng) {{
                        let match = null;
                        neighborhoodAreas.eachLayer(function(layer) {{
                            const feature = layer.feature;
                            if (!feature || match) return;
                            if (typeof layer.getBounds === "function" &&
                                !layer.getBounds().contains(latlng)) return;
                            if (geometryContainsPoint(latlng, feature.geometry)) {{
                                match = layer;
                            }}
                        }});
                        return match;
                    }}
                    window.addEventListener("map-address-selected", function(event) {{
                        const coordinates = event.detail && event.detail.coordinates;
                        if (!Array.isArray(coordinates) || coordinates.length !== 2 ||
                            !coordinates.every(Number.isFinite)) return;
                        const layer = neighborhoodAtPoint(
                            L.latLng(coordinates[1], coordinates[0])
                        );
                        if (layer) traceNeighborhood(layer);
                    }});
                    if (topList) {{
                        topList.addEventListener("click", function(event) {{
                            const row = event.target.closest(".map-top-row");
                            if (!row) return;
                            const nameNode = row.querySelector(".map-top-name");
                            const layer = nameNode &&
                                neighborhoodsByName.get(normalizeNeighborhood(nameNode.textContent));
                            if (layer) traceNeighborhood(layer);
                        }});
                    }}
                    // Hazard layers fade in gently when toggled. The fade starts
                    // near full opacity, so hazard details never sit hidden.
                    const overlayPane = {map_name}.getPane("overlayPane");
                    function fadeOverlayPane() {{
                        if (!overlayPane || typeof overlayPane.animate !== "function" || !mapBarMotionAllowed()) return;
                        overlayPane.animate(
                            [{{ opacity: 0.85 }}, {{ opacity: 1 }}],
                            {{ duration: 200, easing: MAP_BAR_INTRO_EASING }}
                        );
                    }}
                    {map_name}.on("overlayadd", fadeOverlayPane);
                    window.initLocalHouseMarker({map_name});
                }});
                """
            ),
            name="map-address-popup-listener",
        )

        # The map is added to our html file
        sj_map.save(str(MAP_PATH))
        generated_html = MAP_PATH.read_text(encoding="utf-8")
        html_tag = re.search(r"<html[^>]*>", generated_html)
        if not html_tag:
            raise ValueError("Could not find the generated HTML root element.")
        if "lang=" not in html_tag.group(0):
            generated_html = generated_html.replace(
                html_tag.group(0),
                html_tag.group(0)[:-1] + ' lang="en">',
                1,
            )

        generated_html, viewport_count = re.subn(
            r'<meta name="viewport"\s+content=".*?"\s*/>',
            '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />',
            generated_html,
            count=1,
            flags=re.DOTALL,
        )
        if viewport_count != 1:
            raise ValueError("Could not update the generated map viewport settings.")

        if 'rel="icon"' not in generated_html:
            generated_html = generated_html.replace(
                "</title>",
                '</title>\n    <link rel="icon" type="image/webp" href="logo.webp">',
                1,
            )

        # Drop Folium's default optional libraries. This map uses none of them,
        # and each one is a render-blocking external request.
        for unused_pattern in (
            r'\s*<script src="https://code\.jquery\.com/[^"]+"[^>]*></script>',
            r'\s*<script src="https://cdn\.jsdelivr\.net/npm/bootstrap@[^"]+"[^>]*></script>',
            r'\s*<script src="https://cdnjs\.cloudflare\.com/ajax/libs/Leaflet\.awesome-markers/[^"]+"[^>]*></script>',
            r'\s*<link rel="stylesheet" href="https://cdn\.jsdelivr\.net/npm/bootstrap@[^"]+"[^>]*/>',
            r'\s*<link rel="stylesheet" href="https://netdna\.bootstrapcdn\.com/bootstrap/[^"]+"[^>]*/>',
            r'\s*<link rel="stylesheet" href="https://cdn\.jsdelivr\.net/npm/@fortawesome/[^"]+"[^>]*/>',
            r'\s*<link rel="stylesheet" href="https://cdnjs\.cloudflare\.com/ajax/libs/Leaflet\.awesome-markers/[^"]+"[^>]*/>',
            r'\s*<link rel="stylesheet" href="https://cdn\.jsdelivr\.net/gh/python-visualization/folium/[^"]+"[^>]*/>',
            r'\s*<style>\s*/\*\s*\* Glyphicons Halflings.*?</style>',
        ):
            generated_html = re.sub(unused_pattern, "", generated_html, flags=re.DOTALL)

        # address-lookup.js registers the map's "localindex" geocoder provider as
        # soon as it loads, so it has to run after Leaflet and Control.Geocoder.js.
        # Folium emits the plugin scripts after header scripts we add, so move the
        # tag to the end of the head here. It must stay synchronous because the map
        # initializes during parse and calls the provider registered by this file.
        provider_script = '<script src="address-lookup.js?v=8"></script>'
        if provider_script not in generated_html:
            raise ValueError("Could not find the address lookup script tag.")
        generated_html = generated_html.replace(provider_script, "", 1)
        generated_html = generated_html.replace(
            "</head>", provider_script + "\n</head>", 1
        )

        generated_html, geocoder_collapsed_count = re.subn(
            r'("collapsed": )false(\s*,\s*"position": "topright")',
            r'\1window.matchMedia("(max-width: 700px)").matches\2',
            generated_html,
            count=1,
        )
        if geocoder_collapsed_count != 1:
            raise ValueError("Could not configure the mobile address search control.")

        # Glide to a searched address instead of jumping there.
        geocode_move_replacement = (
            'if (!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) '
            '&& typeof ' + map_name + '.flyTo === "function") {\n'
            '                    ' + map_name + '.flyTo(e.geocode.center, zoom, { duration: 0.3, easeLinearity: 0.25 });\n'
            '                } else {\n'
            '                    ' + map_name + '.setView(e.geocode.center, zoom);\n'
            '                }'
        )
        generated_html, geocode_move_count = re.subn(
            r"(" + re.escape(map_name) + r")\.setView\(e\.geocode\.center, zoom\);",
            lambda match: geocode_move_replacement,
            generated_html,
            count=1,
        )
        if geocode_move_count != 1:
            raise ValueError("Could not smooth the address search map move.")

        generated_html, layers_collapsed_count = re.subn(
            r'("position": "topright",\s*"collapsed": )false',
            r'\1window.matchMedia("(max-width: 700px)").matches',
            generated_html,
            count=1,
        )
        if layers_collapsed_count != 1:
            raise ValueError("Could not configure the mobile map layers control.")

        body_tag = re.search(r"<body[^>]*>", generated_html)
        body_close = generated_html.rfind("</body>")
        if not body_tag or body_close < body_tag.end():
            raise ValueError("Could not find the generated HTML body.")
        generated_html = (
            generated_html[: body_tag.end()]
            + '\n<main id="map-main">'
            + generated_html[body_tag.end() : body_close]
            + "\n</main>\n"
            + generated_html[body_close:]
        )

        if '<main id="map-main">' not in generated_html or "<script src=" not in generated_html:
            raise ValueError("Could not add the map error message.")
        generated_html = generated_html.replace(
            '<main id="map-main">',
            '<main id="map-main">' + MAP_ERROR_HTML,
            1,
        )
        generated_html = generated_html.replace(
            "<script src=", MAP_ERROR_SCRIPT + "\n<script src=", 1
        )

        generated_html = re.sub(r"[ \t]+$", "", generated_html, flags=re.MULTILINE)
        MAP_PATH.write_text(generated_html, encoding="utf-8")
        print(f"Map was generated at {MAP_PATH.relative_to(ROOT)}")

    except FileNotFoundError as e:
        print(f"Missing file: {e}")
    except ValueError as e:
        print(f"Bad data or color mapping: {e}")
    except Exception as e:
        print(f"An unexpected error occurred: {e}")


if __name__ == "__main__":
    main()
