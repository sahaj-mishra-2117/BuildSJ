(() => {
  const DATA_PATH = "addresses_d10.geojson";
  const MIN_QUERY_LENGTH = 2;
  const MAX_SUGGESTIONS = 8;

  function normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase()
      .trim();
  }

  async function loadAddresses() {
    const response = await fetch(new URL(DATA_PATH, document.baseURI));
    if (!response.ok) {
      throw new Error(`Address data unavailable (${response.status}).`);
    }

    const data = await response.json();
    if (!data || !Array.isArray(data.features)) {
      throw new Error("Address data has an unexpected GeoJSON format.");
    }

    let skipped = 0;
    const addresses = [];
    for (const feature of data.features) {
      const properties = feature && feature.properties;
      const coordinates = feature && feature.geometry && feature.geometry.coordinates;
      const longitude = Array.isArray(coordinates) ? Number(coordinates[0]) : NaN;
      const latitude = Array.isArray(coordinates) ? Number(coordinates[1]) : NaN;
      const label = properties && typeof properties.label === "string"
        ? properties.label.trim()
        : "";

      if (
        !label ||
        !Number.isFinite(longitude) ||
        !Number.isFinite(latitude) ||
        longitude < -180 ||
        longitude > 180 ||
        latitude < -90 ||
        latitude > 90
      ) {
        skipped += 1;
        continue;
      }

      const street = typeof properties.street === "string" ? properties.street : "";
      const searchableText = [
        label,
        properties.housenumber,
        street,
        properties.unit,
        properties.city,
        properties.suburb,
        properties.postcode,
      ].filter(value => typeof value === "string").join(" ");

      addresses.push({
        label,
        longitude,
        latitude,
        normalizedLabel: normalize(label),
        normalizedStreet: normalize(street),
        normalizedText: normalize(searchableText),
      });
    }

    if (skipped) {
      console.warn(`Ignored ${skipped} invalid address record(s).`);
    }
    return addresses;
  }

  function matchScore(address, query) {
    if (address.normalizedLabel.startsWith(query)) return 0;
    if (address.normalizedStreet.startsWith(query)) return 1;
    if (address.normalizedText.includes(query)) return 2;
    return -1;
  }

  window.initAddressSearch = map => {
    document
      .querySelectorAll(".leaflet-control-geocoder:not(.buildsj-address-search)")
      .forEach(control => control.remove());

    let addressRequest;
    let activeIndex = -1;
    let searchMarker = null;

    const wrapper = document.createElement("div");
    wrapper.className = "leaflet-control-geocoder buildsj-address-search";

    const input = document.createElement("input");
    input.type = "search";
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Search District 10 addresses");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", "buildsj-address-suggestions");
    input.placeholder = "Search addresses";

    const suggestions = document.createElement("div");
    suggestions.id = "buildsj-address-suggestions";
    suggestions.className = "buildsj-address-suggestions";
    suggestions.setAttribute("role", "listbox");
    suggestions.setAttribute("aria-label", "Address suggestions");
    suggestions.hidden = true;

    const status = document.createElement("div");
    status.className = "buildsj-address-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.hidden = true;

    wrapper.append(input, suggestions, status);
    L.DomEvent.disableClickPropagation(wrapper);
    L.DomEvent.disableScrollPropagation(wrapper);

    const control = L.control({ position: "topright" });
    control.onAdd = () => wrapper;
    control.addTo(map);

    function closeSuggestions() {
      suggestions.replaceChildren();
      suggestions.hidden = true;
      status.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      activeIndex = -1;
    }

    function setActiveOption(index) {
      const options = Array.from(suggestions.querySelectorAll('[role="option"]'));
      if (!options.length) return;

      activeIndex = (index + options.length) % options.length;
      options.forEach((option, optionIndex) => {
        option.setAttribute("aria-selected", String(optionIndex === activeIndex));
      });
      input.setAttribute("aria-activedescendant", options[activeIndex].id);
      options[activeIndex].scrollIntoView({ block: "nearest" });
    }

    function selectAddress(address) {
      if (searchMarker && !searchMarker.options.isLocalHouseMarker) {
        map.removeLayer(searchMarker);
      }

      map.setView(
        [address.latitude, address.longitude],
        Math.max(map.getZoom(), 16)
      );
      searchMarker = L.marker([address.latitude, address.longitude]).addTo(map);
      searchMarker.bindTooltip(document.createTextNode(address.label));
      input.value = address.label;
      closeSuggestions();

      window.dispatchEvent(new CustomEvent("map-address-selected", {
        detail: {
          address: address.label,
          coordinates: [address.longitude, address.latitude],
          marker: searchMarker,
        },
      }));
    }

    async function updateSuggestions() {
      const query = normalize(input.value);
      closeSuggestions();
      if (query.length < MIN_QUERY_LENGTH) return;

      status.textContent = "Loading address suggestions…";
      status.hidden = false;

      try {
        addressRequest ||= loadAddresses();
        const addresses = await addressRequest;
        if (query !== normalize(input.value)) return;

        const matches = addresses
          .map(address => ({ address, score: matchScore(address, query) }))
          .filter(match => match.score >= 0)
          .sort((left, right) =>
            left.score - right.score ||
            left.address.label.localeCompare(right.address.label, undefined, {
              numeric: true,
              sensitivity: "base",
            })
          )
          .slice(0, MAX_SUGGESTIONS);

        if (!matches.length) {
          status.textContent = "No matching addresses found.";
          return;
        }

        status.hidden = true;
        matches.forEach(({ address }, index) => {
          const option = document.createElement("button");
          option.type = "button";
          option.id = `buildsj-address-option-${index}`;
          option.className = "buildsj-address-suggestion";
          option.setAttribute("role", "option");
          option.setAttribute("aria-selected", "false");
          option.tabIndex = -1;
          option.textContent = address.label;
          option.addEventListener("mousedown", event => event.preventDefault());
          option.addEventListener("mouseenter", () => setActiveOption(index));
          option.addEventListener("click", () => selectAddress(address));
          suggestions.append(option);
        });

        suggestions.hidden = false;
        input.setAttribute("aria-expanded", "true");
      } catch (error) {
        if (query !== normalize(input.value)) return;
        status.textContent = "Address suggestions could not be loaded.";
        console.error("Could not load local address suggestions:", error.message || error);
      }
    }

    input.addEventListener("input", updateSuggestions);
    input.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" && !suggestions.hidden) {
        event.preventDefault();
        setActiveOption(activeIndex + 1);
      } else if (event.key === "ArrowUp" && !suggestions.hidden) {
        event.preventDefault();
        setActiveOption(activeIndex < 0 ? suggestions.children.length - 1 : activeIndex - 1);
      } else if (event.key === "Enter" && !suggestions.hidden) {
        event.preventDefault();
        const index = activeIndex < 0 ? 0 : activeIndex;
        const option = suggestions.children[index];
        if (option) option.click();
      } else if (event.key === "Escape") {
        closeSuggestions();
      }
    });

    document.addEventListener("pointerdown", event => {
      if (!wrapper.contains(event.target)) closeSuggestions();
    });
  };
})();
