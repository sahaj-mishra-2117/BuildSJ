(() => {
  const form = document.getElementById("checklist-address-form");
  const input = document.getElementById("checklist-address-input");
  const suggestions = document.getElementById("checklist-address-suggestions");
  const status = document.getElementById("checklist-address-status");

  let savedAddress = "";
  let editedByUser = false;
  let searchTimer = null;

  /* The lookup runs against addresses.json in this folder, not a remote
     geocoder, so it never waits on the network after the first page load. */
  function lookup() {
    if (!window.addressLookup) throw new Error("Address lookup is unavailable.");
    return window.addressLookup;
  }

  function closeSuggestions() {
    suggestions.hidden = true;
    suggestions.replaceChildren();
    input.setAttribute("aria-expanded", "false");
  }

  function handleSaveError(error) {
    console.error("Could not find or save the preferred address:", error.message || error);
    status.textContent = "We couldn't save that address. Please try again.";
  }

  function addOption(entry) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "checklist-address-option";
    option.setAttribute("role", "option");

    const label = document.createElement("span");
    label.textContent = entry.label;
    option.appendChild(label);

    const note = document.createElement("small");
    if (entry.saved) note.textContent = "Your saved address";
    else if (entry.record && !entry.record.housenumber) note.textContent = "Add a house number to use this address";
    if (note.textContent) option.appendChild(note);

    option.addEventListener("click", () => {
      input.value = entry.label;
      closeSuggestions();

      if (entry.saved) return;
      if (entry.record && entry.record.housenumber) {
        saveRecord(entry.record).catch(handleSaveError);
      } else {
        status.textContent = "Add the house number so we can save your address.";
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
    input.setAttribute("aria-expanded", String(!suggestions.hidden));
  }

  async function saveRecord(record) {
  const label = record.label;

  window.saveAddressLocally(label);
  window.loadSavedAddressLocally();
  savedAddress = label;
  input.value = label;

  const coordinates = [Number(record.lng), Number(record.lat)];
  if (Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])) {
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (error) throw error;
      if (data.session && window.profileAddress?.save) {
        await window.profileAddress.save(data.session, coordinates);
        status.textContent = "Your address stays on this device. Your neighborhood and hazard zone are saved to your account.";
      } else {
        status.textContent = "Your address stays on this device. Sign in to save your neighborhood and hazard zone to your account.";
      }
    } catch (error) {
      console.error("Could not save your neighborhood and hazard zone:", error.message || error);
      status.textContent = "Your address is saved on this device, but we couldn't save your neighborhood and hazard zone. Please try again.";
    }
  } else {
    status.textContent = "Your address is saved on this device.";
  }

  window.neighborhoodProgress?.refresh();
}

  async function saveAddress(text) {
    const query = text.trim();
    if (!query) return;

    status.textContent = "Looking for that address…";
    try {
      const records = await lookup().suggest(query, 1);
      const record = records[0];
      if (!record) {
        status.textContent = "We couldn't find that address. Check the street name and house number.";
        return;
      }
      if (!record.housenumber) {
        status.textContent = `We found ${record.street}, but we need a house number. Add one to save the address.`;
        return;
      }
      await saveRecord(record);
    } catch (error) {
      handleSaveError(error);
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
    window.clearTimeout(searchTimer);

    const query = input.value.trim();
    if (query.length < 2) {
      renderSuggestions([]);
      return;
    }

    searchTimer = window.setTimeout(async () => {
      try {
        const records = await lookup().suggest(query, 5);
        if (input.value.trim() !== query) return;
        renderSuggestions(records);
      } catch (error) {
        console.error("Could not load address suggestions:", error.message || error);
        renderSuggestions([]);
        status.textContent = "We can't load address suggestions right now. Try again in a moment.";
      }
    }, 120);
  });

  input.addEventListener("focus", () => {
    if (!input.value.trim()) renderSuggestions([]);
  });

  input.addEventListener("keydown", event => {
    if (event.key === "Escape") closeSuggestions();
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    window.clearTimeout(searchTimer);
    closeSuggestions();
    saveAddress(input.value);
  });

  document.addEventListener("click", event => {
    if (!form.contains(event.target)) closeSuggestions();
  });

  loadSavedAddress().catch(error => {
    console.error("Could not load the saved address:", error.message || error);
    status.textContent = "We couldn't load your saved address.";
  });

  if (window.addressLookup) {
    window.addressLookup.ready().catch(error => {
      console.warn("Could not preload the address index:", error.message || error);
    });
  }

  
})();
