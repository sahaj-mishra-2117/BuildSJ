(() => {
  function candidateList() {
    const control = document.querySelector(".leaflet-control-geocoder");
    if (!control) return null;

    let list = control.querySelector("[data-map-address-candidates]");
    if (!list) {
      list = document.createElement("div");
      list.className = "buildsj-address-suggestions";
      list.setAttribute("data-map-address-candidates", "");
      list.setAttribute("role", "region");
      list.setAttribute("aria-label", "Nearby address choices");
      list.setAttribute("aria-live", "polite");
      list.hidden = true;
      control.appendChild(list);
    }
    return list;
  }

  function closeCandidates() {
    const list = document.querySelector("[data-map-address-candidates]");
    if (list) {
      list.hidden = true;
      list.replaceChildren();
    }
    const control = document.querySelector(".leaflet-control-geocoder");
    if (control) control.classList.remove("has-address-candidates");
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
    closeCandidates();
  });

  window.addEventListener("map-address-candidates", event => {
    const control = document.querySelector(".leaflet-control-geocoder");
    const searchInput = control && control.querySelector("input");
    const candidates = event.detail && event.detail.candidates;
    if (!control || !searchInput || !Array.isArray(candidates)) {
      console.error("Could not display nearby address choices: the map search control is unavailable.");
      return;
    }

    closeCandidates();
    if (!candidates.length) return;

    if (candidates.length === 1) {
      searchInput.value = candidates[0].label;
      return;
    }

    const list = candidateList();
    if (!list) {
      console.error("Could not display nearby address choices: the map search control is unavailable.");
      return;
    }

    searchInput.value = "";
    const note = document.createElement("p");
    note.className = "buildsj-address-suggestion-note";
    note.textContent = "Nearby streets are close here. Choose the correct address.";
    list.appendChild(note);
    control.classList.add("has-address-candidates");

    candidates.forEach(candidate => {
      if (!candidate || typeof candidate.label !== "string" || !candidate.label) return;

      const option = document.createElement("button");
      option.type = "button";
      option.className = "buildsj-address-suggestion";

      const label = document.createElement("span");
      label.textContent = candidate.label;
      option.appendChild(label);

      if (Number.isFinite(candidate.meters)) {
        const distance = document.createElement("small");
        distance.textContent = `About ${Math.round(candidate.meters)} m from the pin`;
        option.appendChild(distance);
      }

      option.addEventListener("click", () => {
        searchInput.value = candidate.label;
        closeCandidates();
        searchInput.focus();
      });
      list.appendChild(option);
    });

    list.hidden = list.childElementCount < 2;
  });

  document.addEventListener("input", event => {
    if (event.target.matches(".leaflet-control-geocoder input")) closeCandidates();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeCandidates();
  });
  document.addEventListener("pointerdown", event => {
    const control = document.querySelector(".leaflet-control-geocoder");
    if (control && !control.contains(event.target)) closeCandidates();
  });
})();