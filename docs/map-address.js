(() => {
  const PICKER_STORAGE_KEY = "buildSJ.quickAddressPicker";

  function candidateList() {
    const control = document.querySelector(".leaflet-control-geocoder");
    if (!control) return null;

    let list = control.querySelector("[data-map-address-candidates]");
    if (!list) {
      list = document.createElement("div");
      list.className = "buildsj-address-suggestions";
      list.setAttribute("data-map-address-candidates", "");
      list.setAttribute("role", "region");
      list.setAttribute("aria-label", "Quick address picker results");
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

  function readPickerMode() {
    try {
      const mode = localStorage.getItem(PICKER_STORAGE_KEY);
      return mode === "on" || mode === "off" ? mode : "ask";
    } catch (error) {
      return "ask";
    }
  }

  function writePickerMode(mode) {
    try {
      localStorage.setItem(PICKER_STORAGE_KEY, mode);
    } catch (error) {
      console.warn("Could not save the Quick address picker setting:", error.message || error);
    }
    syncPickerToggle();
  }

  let pickerToggle = null;

  function syncPickerToggle() {
    if (pickerToggle) pickerToggle.checked = readPickerMode() !== "off";
  }

  function initPickerToggle() {
    const searchInput = document.querySelector(".leaflet-control-geocoder input");
    if (searchInput) {
      searchInput.type = "search";
      searchInput.inputMode = "search";
      searchInput.autocomplete = "street-address";
      searchInput.setAttribute("aria-label", "Search for an address in District 10");
    }

    const overlays = document.querySelector(".leaflet-control-layers-overlays");
    if (!overlays || overlays.querySelector("[data-buildsj-picker-toggle]")) return;

    const separator = document.createElement("div");
    separator.className = "leaflet-control-layers-separator";

    const label = document.createElement("label");
    label.className = "buildsj-address-picker-toggle";
    label.title = "Tap the map to find the nearest house address";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("data-buildsj-picker-toggle", "");

    const text = document.createElement("span");
    text.textContent = "Quick address picker";

    label.append(input, text);
    overlays.append(separator, label);
    pickerToggle = input;
    syncPickerToggle();

    input.addEventListener("change", () => {
      writePickerMode(input.checked ? "on" : "off");
    });
  }

  function findLeafletMap() {
    if (typeof L === "undefined") return null;
    return Object.values(window).find(value =>
      value &&
      typeof value === "object" &&
      typeof value.setView === "function" &&
      typeof value.latLngToContainerPoint === "function"
    ) || null;
  }

  function selectCandidate(candidate) {
    if (!candidate || typeof candidate.label !== "string") return;
    const address = candidate.label.trim();
    if (!address) return;
    const lat = Number(candidate.lat);
    const lng = Number(candidate.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    closeCandidates();
    const leafletMap = findLeafletMap();
    if (leafletMap) leafletMap.setView([lat, lng], 15);
    window.dispatchEvent(new CustomEvent("map-address-selected", {
      detail: { address, coordinates: [lng, lat] }
    }));
  }

  let pickerPrompt = null;
  let promptAction = null;

  function promptDialog() {
    if (pickerPrompt) return pickerPrompt;

    const dialog = document.createElement("dialog");
    dialog.className = "buildsj-home-confirmation buildsj-address-picker-prompt";
    dialog.setAttribute("aria-labelledby", "buildsj-address-picker-title");
    dialog.setAttribute("aria-describedby", "buildsj-address-picker-description");
    dialog.innerHTML = `
      <form method="dialog" class="buildsj-home-confirmation-content">
        <p class="buildsj-home-confirmation-eyebrow">Quick address picker</p>
        <h2 id="buildsj-address-picker-title">Find the nearest house?</h2>
        <p id="buildsj-address-picker-description">Find the house address closest to where you tapped on the map?</p>
        <label class="buildsj-address-picker-remember">
          <input type="checkbox" class="buildsj-address-picker-remember-input">
          <span>Don't ask again</span>
        </label>
        <div class="buildsj-home-confirmation-actions">
          <button type="button" class="buildsj-home-cancel">Not now</button>
          <button type="button" class="buildsj-home-save">Find address</button>
        </div>
      </form>
    `;
    document.body.appendChild(dialog);

    dialog.querySelector(".buildsj-home-cancel").addEventListener("click", () => {
      promptAction = "cancel";
      dialog.close("cancel");
    });
    dialog.querySelector(".buildsj-home-save").addEventListener("click", () => {
      promptAction = "pick";
      dialog.close("pick");
    });

    pickerPrompt = dialog;
    return dialog;
  }

  function askToPick(lat, lng) {
    const dialog = promptDialog();
    if (dialog.open) return;
    dialog.returnValue = "";
    promptAction = null;

    dialog.addEventListener("close", () => {
      const action = promptAction;
      promptAction = null;
      if (!action) return;

      const remember = dialog.querySelector(".buildsj-address-picker-remember-input").checked;
      if (remember) writePickerMode(action === "pick" ? "on" : "off");
      if (action === "pick") runPick(lat, lng);
    }, { once: true });

    dialog.showModal();
  }

  async function runPick(lat, lng) {
    if (!window.addressLookup) {
      console.error("Could not look up the clicked map address: address lookup is unavailable.");
      return;
    }

    try {
      const candidates = await window.addressLookup.nearestCandidates(lat, lng, 250);
      window.dispatchEvent(new CustomEvent("map-address-candidates", {
        detail: { candidates, source: "picker" }
      }));
    } catch (error) {
      console.error("Could not look up the clicked map address:", error.message || error);
    }
  }

  let ignorePickUntil = 0;

  window.addEventListener("map-address-pick-request", event => {
    if (Date.now() < ignorePickUntil) return;
    const detail = event.detail || {};
    const lat = Number(detail.lat);
    const lng = Number(detail.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const mode = readPickerMode();
    if (mode === "off") return;
    if (mode === "on") {
      runPick(lat, lng);
      return;
    }
    askToPick(lat, lng);
  });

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
    const source = event.detail && event.detail.source;
    if (!control || !searchInput || !Array.isArray(candidates)) {
      console.error("Could not display nearby address choices: the map search control is unavailable.");
      return;
    }

    closeCandidates();

    if (!candidates.length) {
      if (source !== "picker") return;
      const list = candidateList();
      if (!list) return;

      const title = document.createElement("p");
      title.className = "buildsj-address-picker-title";
      title.textContent = "Quick address picker";
      list.appendChild(title);

      const note = document.createElement("p");
      note.className = "buildsj-address-suggestion-note";
      note.textContent = "No house address found near this spot.";
      list.appendChild(note);

      control.classList.add("has-address-candidates");
      list.hidden = false;
      return;
    }

    const list = candidateList();
    if (!list) {
      console.error("Could not display nearby address choices: the map search control is unavailable.");
      return;
    }

    searchInput.value = "";

    const title = document.createElement("p");
    title.className = "buildsj-address-picker-title";
    title.textContent = "Quick address picker";
    list.appendChild(title);

    const note = document.createElement("p");
    note.className = "buildsj-address-suggestion-note";
    note.textContent = "Choose the house nearest to where you tapped.";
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

      option.addEventListener("pointerdown", event => event.stopPropagation());
      option.addEventListener("click", event => {
        event.stopPropagation();
        selectCandidate(candidate);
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
    if (control && control.contains(event.target)) return;
    const list = document.querySelector("[data-map-address-candidates]");
    if (list && !list.hidden) ignorePickUntil = Date.now() + 500;
    closeCandidates();
  });

  if (document.readyState === "complete") initPickerToggle();
  else window.addEventListener("load", initPickerToggle);
})();
