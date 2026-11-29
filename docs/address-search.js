(() => {
  const normalize = value => String(value || "").toLowerCase().trim();

  window.initAddressSearch = map => {
    const wrapper = document.createElement("div");
    wrapper.className = "leaflet-control-geocoder";

    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = "Search addresses";
    input.setAttribute("aria-label", "Search District 10 addresses");

    const results = document.createElement("div");
    results.className = "buildsj-address-suggestions";
    results.hidden = true;

    const status = document.createElement("div");
    status.className = "buildsj-address-status";
    status.setAttribute("role", "status");
    status.hidden = true;

    wrapper.append(input, results, status);
    L.DomEvent.disableClickPropagation(wrapper);

    const control = L.control({ position: "topright" });
    control.onAdd = () => wrapper;
    control.addTo(map);

    let addressRequest;
    let resultMarker;

    async function showSuggestions() {
      const query = normalize(input.value);
      results.replaceChildren();
      results.hidden = true;
      status.hidden = true;

      if (query.length < 2) return;

      status.textContent = "Loading addresses…";
      status.hidden = false;

      try {
        addressRequest ||= fetch("addresses_d10.geojson")
          .then(response => {
            if (!response.ok) throw new Error(`Address data unavailable (${response.status}).`);
            return response.json();
          })
          .then(data => {
            if (!Array.isArray(data.features)) throw new Error("Unexpected address data format.");
            return data.features
              .filter(feature =>
                feature.properties?.label &&
                Array.isArray(feature.geometry?.coordinates)
              )
              .map(feature => ({
                label: feature.properties.label,
                coordinates: feature.geometry.coordinates,
                searchText: normalize([
                  feature.properties.label,
                  feature.properties.street,
                  feature.properties.housenumber,
                  feature.properties.postcode,
                ].filter(Boolean).join(" ")),
              }));
          });

        const addresses = await addressRequest;
        if (query !== normalize(input.value)) return;

        const matches = addresses
          .filter(address => address.searchText.includes(query))
          .slice(0, 8);

        if (!matches.length) {
          status.textContent = "No matching addresses found.";
          return;
        }

        status.hidden = true;
        matches.forEach(address => {
          const option = document.createElement("button");
          option.type = "button";
          option.className = "buildsj-address-suggestion";
          option.textContent = address.label;
          option.addEventListener("mousedown", event => event.preventDefault());
          option.addEventListener("click", () => {
            const [longitude, latitude] = address.coordinates;
            if (resultMarker && !resultMarker.options.isLocalHouseMarker) {
              map.removeLayer(resultMarker);
            }

            map.setView([latitude, longitude], Math.max(map.getZoom(), 16));
            resultMarker = L.marker([latitude, longitude]).addTo(map);
            input.value = address.label;

            window.dispatchEvent(new CustomEvent("map-address-selected", {
              detail: {
                address: address.label,
                coordinates: [longitude, latitude],
                marker: resultMarker,
              },
            }));

            results.hidden = true;
          });
          results.append(option);
        });

        results.hidden = false;
      } catch (error) {
        status.textContent = "Address suggestions could not be loaded.";
        console.error("Could not load address suggestions:", error);
      }
    }

    input.addEventListener("input", showSuggestions);
    input.addEventListener("keydown", event => {
      if (event.key === "Escape") results.hidden = true;
      if (event.key === "ArrowDown" && results.firstElementChild) {
        event.preventDefault();
        results.firstElementChild.focus();
      }
    });

    document.addEventListener("pointerdown", event => {
      if (!wrapper.contains(event.target)) results.hidden = true;
    });
  };
})();