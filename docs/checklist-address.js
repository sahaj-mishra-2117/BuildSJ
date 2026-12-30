(() => {
  const form = document.getElementById("checklist-address-form");
  const input = document.getElementById("checklist-address-input");
  const suggestions = document.getElementById("checklist-address-suggestions");
  const status = document.getElementById("checklist-address-status");

  let savedAddress = "";
  let editedByUser = false;
  let searchTimer = null;
  let lookupPromise = null;
  let savingAddress = false;
  let zoneNeighborhoodsPromise = null;
  const LOADING_MESSAGE = "Loading address lookup…";

  /* Keep loading classes and error colors in one place, so the visible
     status text and the form state always match. */
  function setFormLoading(loading) {
    form.classList.toggle("is-loading", loading);
    form.setAttribute("aria-busy", loading ? "true" : "false");
  }

  function setStatusMessage(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("is-error", isError);
    input.setAttribute("aria-invalid", isError ? "true" : "false");
  }

  /* The lookup runs against addresses.json in this folder, not a remote
     geocoder. The file is loaded only when the address field is used. */
  function lookup() {
    if (!window.addressLookup) throw new Error("Address lookup is unavailable.");
    return window.addressLookup;
  }

  function startLookup() {
    if (!window.addressLookup) {
      return Promise.reject(new Error("Address lookup is unavailable."));
    }
    if (!lookupPromise) {
      status.textContent = LOADING_MESSAGE;
      lookupPromise = window.addressLookup.ready()
        .then(result => {
          if (status.textContent === LOADING_MESSAGE) status.textContent = "";
          return result;
        })
        .catch(error => {
          lookupPromise = null;
          throw error;
        });
    }
    return lookupPromise;
  }

  function loadZoneNeighborhoods() {
    if (!zoneNeighborhoodsPromise) {
      zoneNeighborhoodsPromise = fetch(new URL("response_zone_neighborhoods.json", document.baseURI))
        .then(response => {
          if (!response.ok) throw new Error(`Response zone list unavailable (${response.status}).`);
          return response.json();
        })
        .catch(error => {
          zoneNeighborhoodsPromise = null;
          throw error;
        });
    }
    return zoneNeighborhoodsPromise;
  }

  function normalizeNeighborhoodName(name) {
    return String(name || "").replace(/\s+n\.?a\.?c?\.?$/i, "").trim().toLowerCase();
  }

  /* The map counts a neighborhood without a response zone as Unassigned.
     Use the same list here so the checklist says the same thing. */
  async function responseZoneFor(record) {
    if (!record || record.outsideDistrict10) return { known: false, zone: null };
    let zoneNeighborhoods;
    try {
      zoneNeighborhoods = await loadZoneNeighborhoods();
    } catch (error) {
      console.warn("Could not load the response zone list:", error.message || error);
      return { known: false, zone: null };
    }
    const key = normalizeNeighborhoodName(record.neighborhood);
    if (!key) return { known: true, zone: null };
    const zone = zoneNeighborhoods[key];
    return { known: true, zone: Number.isInteger(zone) && zone >= 1 ? zone : null };
  }

  function closeSuggestions() {
    suggestions.hidden = true;
    suggestions.replaceChildren();
  }

  function handleSaveError(error) {
    console.error("Could not find or save the preferred address:", error.message || error);
    setStatusMessage("We couldn't save that address. Please try again.", true);
  }

  function addOption(entry) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "checklist-address-option";

    const label = document.createElement("span");
    label.textContent = entry.label;
    option.appendChild(label);

    const note = document.createElement("small");
    if (entry.saved) note.textContent = "Your saved address";
    else if (entry.record && entry.record.outsideDistrict10) note.textContent = "Outside District 10";
    else if (entry.record && !entry.record.housenumber) note.textContent = "Add a house number to use this address";
    if (note.textContent) option.appendChild(note);

    option.addEventListener("click", () => {
      input.value = entry.label;
      closeSuggestions();

      if (entry.saved) return;
      if (entry.record && entry.record.housenumber) {
        saveRecord(entry.record).catch(handleSaveError);
      } else {
        setStatusMessage("Add the house number so we can save your address.", true);
        input.focus();
      }
    });

    suggestions.appendChild(option);
  }

  function renderSuggestions(records) {
    suggestions.replaceChildren();
    const seen = new Set();

    if (savedAddress) {
      seen.add(savedAddress.toLowerCase());
      addOption({ label: savedAddress, record: null, saved: true });
    }

    records.forEach(record => {
      const key = String(record.label || "").toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      addOption({ label: record.label, record, saved: false });
    });

    suggestions.hidden = suggestions.children.length === 0;
  }

  async function saveRecord(record) {
  const label = record.label;
  status.classList.remove("is-error");

  const addressSaved = window.saveAddressLocally(label) === true;
  savedAddress = label;
  input.value = label;

  if (record.outsideDistrict10) {
    const coordinates = [Number(record.lng), Number(record.lat)];
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (error) throw error;
      if (data.session && window.profileAddress?.save &&
          coordinates.every(Number.isFinite)) {
        await window.profileAddress.save(data.session, coordinates);
        status.textContent = addressSaved
          ? "This address is outside District 10. It is saved on this device, and your account's neighborhood and hazard zone were cleared."
          : "This address is outside District 10. Your account's neighborhood and hazard zone were cleared, but it couldn't be saved on this device.";
      } else {
        status.textContent = addressSaved
          ? "This address is outside District 10. It is saved on this device; sign in to clear your account's neighborhood and hazard zone."
          : "This address is outside District 10, and it couldn't be saved on this device.";
      }
    } catch (error) {
      console.error("Could not clear the saved neighborhood and hazard zone:", error.message || error);
      status.textContent = addressSaved
        ? "This address is saved on this device, but we couldn't clear your account's neighborhood and hazard zone. Please try again."
        : "This address is outside District 10, and it couldn't be saved on this device or cleared from your account.";
    }
    window.neighborhoodProgress?.refresh();
    return;
  }

  const zoneResult = await responseZoneFor(record);
  const zonePrefix = zoneResult.known && zoneResult.zone === null
    ? "This address is not inside any response zone, so it counts as Unassigned. "
    : "";

  const coordinates = [Number(record.lng), Number(record.lat)];
  if (Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])) {
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (error) throw error;
      if (data.session && window.profileAddress?.save) {
        await window.profileAddress.save(data.session, coordinates);
        status.textContent = addressSaved
          ? "Your address stays on this device. Your neighborhood and hazard zone are saved to your account."
          : "Your address couldn't be saved on this device, but your neighborhood and hazard zone are saved to your account.";
      } else {
        status.textContent = addressSaved
          ? "Your address stays on this device. Sign in to save your neighborhood and hazard zone to your account."
          : "Your address couldn't be saved on this device. Sign in to save your neighborhood and hazard zone to your account.";
      }
    } catch (error) {
      console.error("Could not save your neighborhood and hazard zone:", error.message || error);
      status.textContent = addressSaved
        ? "Your address is saved on this device, but we couldn't save your neighborhood and hazard zone. Please try again."
        : "Your address couldn't be saved on this device, and we couldn't save your neighborhood and hazard zone. Please try again.";
    }
  } else {
    status.textContent = addressSaved
      ? "Your address is saved on this device."
      : "Your address couldn't be saved on this device.";
  }

  if (zonePrefix) {
    status.textContent = zonePrefix + status.textContent;
  }

  window.neighborhoodProgress?.refresh();
}

  async function saveAddress(text) {
    const query = text.trim();
    if (!query) return;

    setFormLoading(true);
    setStatusMessage("Looking for that address…");
    try {
      await startLookup();
      const records = await lookup().suggest(query, 1);
      const record = records[0];
      if (!record) {
        setStatusMessage("We couldn't find that address. Check the street name and house number.", true);
        return;
      }
      if (!record.housenumber) {
        setStatusMessage(`We found ${record.street}, but we need a house number. Add one to save the address.`, true);
        return;
      }
      await saveRecord(record);
    } catch (error) {
      handleSaveError(error);
    } finally {
      setFormLoading(false);
    }
  }

  async function loadSavedAddress() {
  const address = window.loadSavedAddressLocally();
  savedAddress = address;

  if (!editedByUser) {
    input.value = address;
  }
}

  input.addEventListener("input", () => {
    editedByUser = true;
    status.classList.remove("is-error");
    input.removeAttribute("aria-invalid");
    window.clearTimeout(searchTimer);

    const query = input.value.trim();
    if (query.length < 2) {
      renderSuggestions([]);
      return;
    }

    searchTimer = window.setTimeout(async () => {
      try {
        await startLookup();
        const records = await lookup().suggest(query, 5);
        if (input.value.trim() !== query) return;
        renderSuggestions(records);
      } catch (error) {
        console.error("Could not load address suggestions:", error.message || error);
        renderSuggestions([]);
        setStatusMessage("We can't load address suggestions right now. Try again in a moment.", true);
      }
    }, 120);
  });

  input.addEventListener("focus", () => {
    if (!input.value.trim()) renderSuggestions([]);
    startLookup().catch(error => {
      console.warn("Could not load the address index:", error.message || error);
      if (status.textContent === LOADING_MESSAGE) {
        setStatusMessage("We can't load address suggestions right now. Try again in a moment.", true);
      }
    });
  });

  input.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeSuggestions();
      return;
    }
    if (event.key === "ArrowDown" && !suggestions.hidden) {
      const firstOption = suggestions.querySelector(".checklist-address-option");
      if (firstOption) {
        event.preventDefault();
        firstOption.focus();
      }
    }
  });

  suggestions.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeSuggestions();
      input.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

    const options = Array.from(suggestions.querySelectorAll(".checklist-address-option"));
    const currentIndex = options.indexOf(document.activeElement);
    if (currentIndex === -1) return;

    event.preventDefault();
    if (event.key === "ArrowDown") {
      options[Math.min(options.length - 1, currentIndex + 1)].focus();
    } else if (currentIndex === 0) {
      input.focus();
    } else {
      options[currentIndex - 1].focus();
    }
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    window.clearTimeout(searchTimer);
    closeSuggestions();
    if (savingAddress) return;

    savingAddress = true;
    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    try {
      await saveAddress(input.value);
    } finally {
      savingAddress = false;
      if (submitButton) submitButton.disabled = false;
    }
  });

  document.addEventListener("click", event => {
    if (!form.contains(event.target)) closeSuggestions();
  });

  loadSavedAddress().catch(error => {
    console.error("Could not load the saved address:", error.message || error);
    setStatusMessage("We couldn't load your saved address.", true);
  });

})();
