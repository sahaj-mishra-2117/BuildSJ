/* =========================================
   BUILD SJ - LOCAL ADDRESS LOOKUP

   District 10 has ~124,000 address points. build_address_index.py packs them
   and the neighborhood / fire hazard zone for each one into addresses.json.
   This script loads that file once and answers every suggestion and map click
   in memory, so no external geocoder is called at runtime.
   ========================================= */
(() => {
  "use strict";

  const DATA_URL = "addresses.json";
  const DISTRICT_URL = "district10_boundary.geojson";
  const SUGGESTION_LIMIT = 6;
  const NEIGHBORHOOD_RADIUS_METERS = 400;
  const FIRE_ZONE_RADIUS_METERS = 2000;
  const NEARBY_HOUSE_NUMBERS = 40;
  const REVERSE_CANDIDATE_LIMIT = 5;
  const REVERSE_CANDIDATE_WINDOW_METERS = 35;
  const METERS_PER_DEGREE_LAT = 111320;

  /* Street words people type and the spelling the index stores. */
  const STREET_WORDS = {
    st: "street", str: "street",
    rd: "road",
    ave: "avenue", av: "avenue",
    blvd: "boulevard", boul: "boulevard",
    ct: "court",
    dr: "drive",
    ln: "lane",
    pl: "place",
    ter: "terrace", terr: "terrace",
    cir: "circle",
    hwy: "highway",
    pkwy: "parkway", pky: "parkway",
    wy: "way",
    sq: "square",
    trl: "trail",
    loop: "loop",
    expy: "expressway",
    fwy: "freeway",
    n: "north", s: "south", e: "east", w: "west",
  };

  let indexPromise = null;

  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map(word => STREET_WORDS[word] || word)
      .join(" ");
  }

  function numberValue(raw) {
    const match = String(raw || "").match(/\d+/);
    return match ? Number(match[0]) : Number.POSITIVE_INFINITY;
  }

  function loadIndex() {
    if (indexPromise) return indexPromise;

    const addressesPromise = fetch(new URL(DATA_URL, document.baseURI))
      .then(response => {
        if (!response.ok) throw new Error(`Address index unavailable (${response.status}).`);
        return response.json();
      });
    const districtPromise = fetch(new URL(DISTRICT_URL, document.baseURI))
      .then(response => {
        if (!response.ok) throw new Error(`District 10 boundary unavailable (${response.status}).`);
        return response.json();
      });

    indexPromise = Promise.all([addressesPromise, districtPromise])
      .then(([json, boundary]) => buildIndex(json, boundary))
      .catch(error => {
        indexPromise = null;
        throw error;
      });

    return indexPromise;
  }

  function pointInRing(ring, lng, lat) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function buildDistrictBoundary(geojson) {
    const features = geojson && Array.isArray(geojson.features) ? geojson.features : [];
    const feature = features.find(item => {
      const properties = (item && item.properties) || {};
      return String(properties.DISTRICT ?? properties.district ?? "") === "10";
    }) || features[0];
    const geometry = feature && feature.geometry;
    const polygons = geometry && geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry && geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
    const shapes = [];

    for (const polygon of polygons) {
      const outer = Array.isArray(polygon) ? polygon[0] : null;
      if (!Array.isArray(outer) || outer.length < 3) continue;
      const lngs = outer.map(point => point[0]);
      const lats = outer.map(point => point[1]);
      shapes.push({
        outer,
        holes: polygon.slice(1).filter(hole => Array.isArray(hole) && hole.length >= 3),
        bbox: [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)],
      });
    }

    if (!shapes.length) throw new Error("District 10 boundary is malformed.");
    return shapes;
  }

  function insideDistrict(boundary, lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    for (const shape of boundary) {
      const [minLng, minLat, maxLng, maxLat] = shape.bbox;
      if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;
      if (!pointInRing(shape.outer, lng, lat)) continue;
      if (shape.holes.some(hole => pointInRing(hole, lng, lat))) continue;
      return true;
    }
    return false;
  }

  /* Version 2 stores each address as a short row array next to interned
     string tables. Older versions stored one object per address. */
  function decodeAddresses(json) {
    if (json.version !== 2 || !Array.isArray(json.streets)) {
      return json.addresses;
    }

    const streets = json.streets || [];
    const postcodes = json.postcodes || [];
    const neighborhoods = json.neighborhoods || [];
    const fireZones = json.fire_zones || [];

    return json.addresses.map(row => ({
      house_number: row[0],
      street: streets[row[1]] || "",
      unit: row[2] ?? null,
      postcode: row[3] >= 0 ? postcodes[row[3]] : null,
      neighborhood: row[4] >= 0 ? neighborhoods[row[4]] : null,
      fire_zone: row[5] >= 0 ? fireZones[row[5]] : null,
      latitude: row[6],
      longitude: row[7],
    }));
  }

  function buildIndex(json, boundaryGeojson) {
    if (!json || !Array.isArray(json.addresses)) {
      throw new Error("Address index is malformed.");
    }

    const boundary = buildDistrictBoundary(boundaryGeojson);
    const addresses = decodeAddresses(json);

    /* Two source names can normalize to the same street ("Aaron Court" /
       "Aaron Ct"); they share one index entry. */
    const byName = new Map();
    const entriesByAddress = [];
    const keysByAddress = new Array(addresses.length);
    const keyCache = new Map();

    addresses.forEach((address, position) => {
      const name = address.street;
      let key = keyCache.get(name);
      if (key === undefined) {
        key = normalize(name);
        keyCache.set(name, key);
      }
      let entry = byName.get(key);
      if (!entry) {
        entry = { name, key, numbers: [] };
        byName.set(key, entry);
      }
      entriesByAddress[position] = entry;
      keysByAddress[position] = key;
      entry.numbers.push({
        raw: String(address.house_number),
        value: numberValue(address.house_number),
        index: position,
      });
    });

    const entries = Array.from(new Set(entriesByAddress));
    entries.forEach(entry => {
      entry.numbers.sort((a, b) =>
        a.value - b.value || a.raw.localeCompare(b.raw, undefined, { numeric: true })
      );
    });

    return { json, addresses, entries, entriesByAddress, keysByAddress, byName, boundary };
  }

  function labelFor(index, street, housenumber, postcode, outsideDistrict10 = false) {
    const line1 = housenumber ? `${housenumber} ${street}` : street;
    const city = index.json.city || "San Jose";
    const state = index.json.state || "CA";
    if (outsideDistrict10) {
      const place = [state, postcode].filter(Boolean).join(" ");
      const line2 = [place, "(outside District 10)"].filter(Boolean).join(" ");
      return [line1, line2].filter(Boolean).join(", ");
    }
    const line2 = [city, state].join(", ");
    return [line1, [line2, postcode].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", ");
  }

  function recordFor(index, position, extra = {}) {
    const address = index.addresses[position];
    const housenumber = String(address.house_number || "");
    const street = address.street || "";
    const outsideDistrict10 = !insideDistrict(index.boundary, address.latitude, address.longitude);

    return {
      street,
      housenumber,
      unit: address.unit,
      lat: address.latitude,
      lng: address.longitude,
      neighborhood: outsideDistrict10 ? null : address.neighborhood,
      fireZone: address.fire_zone,
      postcode: address.postcode,
      outsideDistrict10,
      label: labelFor(index, street, housenumber, address.postcode, outsideDistrict10),
      ...extra,
    };
  }

  function streetRecord(index, entry) {
    /* A street without a house number is a hint, not an address to save. */
    const middle = entry.numbers[Math.floor(entry.numbers.length / 2)];
    const record = recordFor(index, middle.index);
    record.housenumber = "";
    record.label = labelFor(index, record.street, "", record.postcode, record.outsideDistrict10);
    record.streetOnly = true;
    return record;
  }

  /* People paste the whole saved label back in, and type a ZIP after the
     street. Neither belongs to the street name. */
  function cleanStreetText(value) {
    return String(value || "")
      .replace(/#/g, " ")
      .replace(/,/g, " ")
      .replace(/\b(?:san\s+jos[eé]|california|ca)\b/gi, " ")
      .replace(/\b\d{5}(?:-\d{4})?\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function splitQuery(text) {
    const cleaned = cleanStreetText(text);
    const match = cleaned.match(/^(\d+[a-z]?(?:\s*-\s*\d+[a-z]?)?)\s+(.+)$/i);
    if (!match) return { number: "", streetText: cleaned };
    return { number: match[1].replace(/\s+/g, ""), streetText: match[2] };
  }

  function rankStreets(index, query) {
    const tokens = query.split(" ").filter(Boolean);
    if (!tokens.length) return [];

    const ranked = [];
    for (const entry of index.entries) {
      let score;
      if (entry.key === query) score = 0;
      else if (entry.key.startsWith(query)) score = 1;
      else if (tokens.every(token => entry.key.split(" ").some(word => word.startsWith(token)))) score = 2;
      else continue;

      ranked.push({ entry, score, length: entry.key.length });
    }

    ranked.sort((a, b) =>
      a.score - b.score ||
      a.length - b.length ||
      a.entry.name.localeCompare(b.entry.name)
    );
    return ranked.map(item => item.entry);
  }

  function nearestNumber(entry, rawNumber) {
    const target = numberValue(rawNumber);
    if (!Number.isFinite(target)) return null;

    const numbers = entry.numbers;
    let low = 0;
    let high = numbers.length - 1;
    let closest = null;
    let closestGap = Number.POSITIVE_INFINITY;

    while (low <= high) {
      const middle = (low + high) >> 1;
      const value = numbers[middle].value;
      const gap = Math.abs(value - target);
      if (gap < closestGap) {
        closestGap = gap;
        closest = numbers[middle];
      }
      if (value < target) low = middle + 1;
      else if (value > target) high = middle - 1;
      else break;
    }

    return closestGap <= NEARBY_HOUSE_NUMBERS ? closest : null;
  }

  function firstHousesWithNumberPrefix(index, prefix, limit) {
    const addresses = index.addresses;
    if (!addresses.length) return [];

    const target = Number(prefix);
    let low = 0;
    let high = addresses.length - 1;

    while (low <= high) {
      const middle = (low + high) >> 1;
      const value = numberValue(addresses[middle].house_number);
      if (value < target) low = middle + 1;
      else high = middle - 1;
    }

    const results = [];
    const seen = new Set();

    for (let position = low; position < addresses.length; position++) {
      const address = addresses[position];
      const houseNumber = String(address.house_number);
      if (numberValue(houseNumber) > target && !houseNumber.startsWith(prefix)) break;
      if (!houseNumber.startsWith(prefix)) continue;

      const record = recordFor(index, position, {
        exactHouse: String(address.house_number) === prefix,
      });
      if (!seen.has(record.label)) {
        seen.add(record.label);
        results.push(record);
        if (results.length >= limit) break;
      }
    }

    return results;
  }

  async function suggest(query, limit = SUGGESTION_LIMIT) {
    const index = await loadIndex();
    const text = String(query || "").trim();
    if (text.length < 3) return [];

    if (/^\d+$/.test(text)) {
      return firstHousesWithNumberPrefix(index, text, limit);
    }

    const { number, streetText } = splitQuery(text);
    const streetQuery = normalize(streetText);
    if (!streetQuery) return [];

    const results = [];
    const seen = new Set();

    /* Direct address queries such as "123 Main" must match one address
       record, rather than treating the number as an approximate street hint. */
    if (number) {
      const numberText = number.toLowerCase();
      const addresses = index.addresses;
      const keysByAddress = index.keysByAddress;
      for (let position = 0; position < addresses.length; position++) {
        const address = addresses[position];
        const houseNumber = String(address.house_number || "").toLowerCase();
        if (!houseNumber.startsWith(numberText)) continue;
        if (!keysByAddress[position].startsWith(streetQuery)) continue;

        const record = recordFor(index, position, {
          exactHouse: houseNumber === numberText,
        });
        if (!seen.has(record.label)) {
          seen.add(record.label);
          results.push(record);
        }
        if (results.length >= limit) break;
      }
      if (results.length) return results;
    }

    for (const entry of rankStreets(index, streetQuery).slice(0, 8)) {
      if (number) {
        const prefixMatches = entry.numbers.filter(item =>
          item.raw.toLowerCase().startsWith(number.toLowerCase())
        );
        if (prefixMatches.length) {
          for (const match of prefixMatches.slice(0, limit)) {
            const record = recordFor(index, match.index, {
              exactHouse: match.raw.toLowerCase() === number.toLowerCase(),
            });
            if (!seen.has(record.label)) {
              seen.add(record.label);
              results.push(record);
            }
            if (results.length >= limit) break;
          }
          continue;
        }

        const exact = entry.numbers.find(item => item.raw.toLowerCase() === number.toLowerCase());
        if (exact) {
          const record = recordFor(index, exact.index, { exactHouse: true });
          if (!seen.has(record.label)) { seen.add(record.label); results.push(record); }
          continue;
        }

        const nearby = nearestNumber(entry, number);
        if (nearby) {
          const record = recordFor(index, nearby.index, { exactHouse: false });
          /* Label the house number actually found so nobody saves a guess. */
          record.label = labelFor(index, record.street, record.housenumber, record.postcode, record.outsideDistrict10);
          if (!seen.has(record.label)) { seen.add(record.label); results.push(record); }
          continue;
        }
      }

      const record = streetRecord(index, entry);
      if (!seen.has(record.label)) { seen.add(record.label); results.push(record); }
    }

    return results.slice(0, limit);
  }

  async function nearestCandidates(
    lat,
    lng,
    maxMeters = Number.POSITIVE_INFINITY,
    limit = REVERSE_CANDIDATE_LIMIT
  ) {
    const index = await loadIndex();
    const latitude = Number(lat);
    const longitude = Number(lng);
    const radius = Number(maxMeters);
    const resultLimit = Number.isSafeInteger(limit) && limit > 0
      ? limit
      : REVERSE_CANDIDATE_LIMIT;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Number.isNaN(radius) ||
      radius < 0
    ) return [];

    const addresses = index.addresses;
    const cos = Math.cos((latitude * Math.PI) / 180);
    const nearestByStreet = new Map();

    for (let i = 0; i < addresses.length; i++) {
      const address = addresses[i];
      const street = index.entriesByAddress[i];
      if (!street) continue;
      const dLat = address.latitude - latitude;
      const dLng = (address.longitude - longitude) * cos;
      const squared = dLat * dLat + dLng * dLng;
      const meters = Math.sqrt(squared) * METERS_PER_DEGREE_LAT;
      if (meters > radius) continue;

      const current = nearestByStreet.get(street.key);
      if (!current || squared < current.squared) {
        nearestByStreet.set(street.key, { position: i, squared, meters });
      }
    }

    const candidates = Array.from(nearestByStreet.values())
      .map(candidate => recordFor(index, candidate.position, { meters: candidate.meters }))
      .sort((a, b) =>
        a.meters - b.meters ||
        a.street.localeCompare(b.street) ||
        a.housenumber.localeCompare(b.housenumber, undefined, { numeric: true })
      );
    if (!candidates.length) return [];

    const cutoff = Math.min(
      radius,
      candidates[0].meters + REVERSE_CANDIDATE_WINDOW_METERS
    );
    return candidates
      .filter(candidate => candidate.meters <= cutoff)
      .slice(0, resultLimit);
  }

  async function nearest(lat, lng, maxMeters = Number.POSITIVE_INFINITY) {
    const candidates = await nearestCandidates(lat, lng, maxMeters, 1);
    return candidates[0] || null;
  }

  function coordinatesOf(coordinates) {
    if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
    const lng = Number(coordinates[0]);
    const lat = Number(coordinates[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    return { lat, lng };
  }

  async function isInDistrict10(coordinates) {
    const point = coordinatesOf(coordinates);
    if (!point) return false;
    const index = await loadIndex();
    return insideDistrict(index.boundary, point.lat, point.lng);
  }

  async function neighborhoodFor(coordinates) {
    const point = coordinatesOf(coordinates);
    if (!point) return null;
    const index = await loadIndex();
    if (!insideDistrict(index.boundary, point.lat, point.lng)) return null;
    const hit = await nearest(point.lat, point.lng, NEIGHBORHOOD_RADIUS_METERS);
    return hit ? hit.neighborhood : null;
  }

  async function fireZoneFor(coordinates) {
    const point = coordinatesOf(coordinates);
    if (!point) return null;
    const hit = await nearest(point.lat, point.lng, FIRE_ZONE_RADIUS_METERS);
    return hit ? hit.fireZone : null;
  }

  function ready() {
    return loadIndex().then(index => ({
      streets: index.entries.length,
      points: index.addresses.length,
      generatedAt: index.json.generated_at || null,
    }));
  }

  window.addressLookup = {
    ready,
    suggest,
    nearestCandidates,
    isInDistrict10,
    neighborhoodFor,
    fireZoneFor,
  };

  document.addEventListener("wheel", event => {
    if (event.target.closest(
      ".buildsj-address-suggestions, .buildsj-address-status, .leaflet-control-geocoder-alternatives"
    )) {
      event.stopPropagation();
    }
  }, { passive: true });

  let directSearchTimer = null;

  function directResultsPanel(control) {
    let panel = control.querySelector("[data-buildsj-direct-results]");
    if (!panel) {
      panel = document.createElement("div");
      panel.setAttribute("data-buildsj-direct-results", "");
      panel.className = "buildsj-address-suggestions";
      panel.addEventListener("wheel", event => {
        event.stopPropagation();
      }, { passive: true });
      control.appendChild(panel);
    }
    return panel;
  }

  function directStatusPanel(control) {
    let status = control.querySelector("[data-buildsj-direct-status]");
    if (!status) {
      status = document.createElement("p");
      status.setAttribute("data-buildsj-direct-status", "");
      status.className = "buildsj-address-status";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.addEventListener("wheel", event => {
        event.stopPropagation();
      }, { passive: true });
      control.appendChild(status);
    }
    return status;
  }

  function hideDirectStatus(control) {
    const status = control && control.querySelector("[data-buildsj-direct-status]");
    if (!status) return;
    status.hidden = true;
    status.textContent = "";
    status.classList.remove("is-loading", "is-error");
    if (control) control.classList.remove("is-searching");
  }

  async function showDirectResults(input) {
    const control = input.closest(".leaflet-control-geocoder");
    if (!control) return;

    const panel = directResultsPanel(control);
    const status = directStatusPanel(control);
    const query = String(input.value || "").trim();
    panel.replaceChildren();
    hideDirectStatus(control);

    control.querySelectorAll(".leaflet-control-geocoder-alternatives").forEach(native => {
      native.hidden = true;
      native.style.setProperty("display", "none", "important");
    });

    if (query.length < 3) {
      panel.hidden = true;
      hideDirectStatus(control);
      return;
    }

    // Show a short loading state while the local index answers.
    control.classList.add("is-searching");
    status.classList.remove("is-error");
    status.classList.add("is-loading");
    status.textContent = "Searching addresses…";
    status.hidden = false;

    let records;
    try {
      records = await suggest(query, 20);
    } catch (error) {
      console.error("Could not load address suggestions:", error.message || error);
      if (String(input.value || "").trim() !== query) return;
      panel.hidden = true;
      control.classList.remove("is-searching");
      status.classList.remove("is-loading");
      status.classList.add("is-error");
      status.textContent = "We can't load address suggestions right now. Try again in a moment.";
      status.hidden = false;
      return;
    }
    if (String(input.value || "").trim() !== query) return;

    control.classList.remove("is-searching");
    status.classList.remove("is-loading");
    status.hidden = true;
    status.textContent = "";

    if (!records.length) {
      panel.hidden = true;
      return;
    }

    panel.hidden = false;
    records.forEach(record => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "buildsj-address-suggestion";
      button.textContent = record.label;
      button.addEventListener("mousedown", event => event.preventDefault());
      button.addEventListener("click", () => {
        input.value = record.label;
        panel.hidden = true;
        const leafletMap = typeof L !== "undefined"
          ? Object.values(window).find(value =>
              value && typeof value === "object" && typeof value.setView === "function"
            )
          : null;
        if (leafletMap) {
          const reducedMotion = window.matchMedia &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          if (!reducedMotion && typeof leafletMap.flyTo === "function") {
            leafletMap.flyTo([record.lat, record.lng], 15, {
              duration: 0.3,
              easeLinearity: 0.25,
            });
          } else {
            leafletMap.setView([record.lat, record.lng], 15);
          }
        }
        window.dispatchEvent(new CustomEvent("map-address-selected", {
          detail: {
            address: record.label,
            coordinates: [record.lng, record.lat],
          },
        }));
      });
      panel.appendChild(button);
    });
  }

  function closeDirectResults() {
    const panel = document.querySelector("[data-buildsj-direct-results]");
    const status = document.querySelector("[data-buildsj-direct-status]");
    let closed = false;
    if (panel && !panel.hidden) {
      panel.hidden = true;
      panel.replaceChildren();
      closed = true;
    }
    if (status && !status.hidden) {
      status.hidden = true;
      status.textContent = "";
      closed = true;
    }
    return closed;
  }

  document.addEventListener("input", event => {
    if (!event.target.matches(".leaflet-control-geocoder input")) return;
    clearTimeout(directSearchTimer);
    directSearchTimer = setTimeout(() => showDirectResults(event.target), 50);
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (closeDirectResults()) {
      const input = document.querySelector(".leaflet-control-geocoder input");
      if (input) input.focus();
    }
  });

  document.addEventListener("pointerdown", event => {
    const control = document.querySelector(".leaflet-control-geocoder");
    if (control && control.contains(event.target)) return;
    closeDirectResults();
  });

  document.addEventListener("click", event => {
    const icon = event.target.closest(".leaflet-control-geocoder-icon");
    if (!icon) return;
    const control = icon.closest(".leaflet-control-geocoder");
    const panel = control && control.querySelector("[data-buildsj-direct-results]");
    if (panel) {
      panel.hidden = true;
      panel.replaceChildren();
    }
    hideDirectStatus(control);
  });

  /* Let the map's search box use the same index instead of a remote geocoder. */
  function registerLeafletProvider() {
    if (typeof L === "undefined" || !L.Control || !L.Control.Geocoder) return false;
    if (L.Control.Geocoder.localindex) return true;

    L.Control.Geocoder.localindex = function () {
      const toLeaflet = record => ({
        name: record.label,
        center: L.latLng(record.lat, record.lng),
        bbox: L.latLngBounds([record.lat, record.lng], [record.lat, record.lng]),
        properties: record,
      });

      return {
        async geocode(query) {
          if (String(query || "").trim().length < 3) return [];
          return (await suggest(query)).map(toLeaflet);
        },
        async suggest(query) {
          if (String(query || "").trim().length < 3) return [];
          return (await suggest(query)).map(toLeaflet);
        },
        async reverse(latlng) {
          const candidates = await nearestCandidates(latlng.lat, latlng.lng, 250);
          return candidates.map(toLeaflet);
        },
      };
    };

    return true;
  }

  if (window.location.pathname.endsWith("/map.html") && !registerLeafletProvider()) {
    document.addEventListener("DOMContentLoaded", registerLeafletProvider);
    window.addEventListener("load", function () {
      if (!registerLeafletProvider()) {
        console.error("Address search could not start: the map geocoder library is missing.");
      }
    });
  }
})();
