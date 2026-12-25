(() => {
  function initSearchInput() {
    const searchInput = document.querySelector(".leaflet-control-geocoder input");
    if (!searchInput) return;
    searchInput.type = "search";
    searchInput.inputMode = "search";
    searchInput.autocomplete = "street-address";
    searchInput.setAttribute("aria-label", "Search for an address in District 10");
  }

  window.addEventListener("map-address-selected", event => {
    const selection = event.detail || {};
    const address = typeof selection === "string"
      ? selection.trim()
      : typeof selection.address === "string"
        ? selection.address.trim()
        : "";

    if (!address) return;
    const searchInput = document.querySelector(".leaflet-control-geocoder input");
    if (searchInput) searchInput.value = address;
  });

  if (document.readyState === "complete") initSearchInput();
  else window.addEventListener("load", initSearchInput);
})();
