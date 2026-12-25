(() => {
  const LEGACY_STORAGE_KEY = "buildSJ.localHouseMarker";
  const STORAGE_PREFIX = `${LEGACY_STORAGE_KEY}:`;

  function locationStorageKey(userId) {
    return `${STORAGE_PREFIX}${userId}`;
  }

  function getSupabaseClient() {
    try {
      return typeof supabaseClient === "undefined" ? null : supabaseClient;
    } catch (error) {
      return null;
    }
  }

  function readLocation(userId) {
    const key = locationStorageKey(userId);
    const stored = localStorage.getItem(key);
    if (!stored) return null;

    try {
      const location = JSON.parse(stored);
      const coordinates = location && location.coordinates;
      if (
        !Array.isArray(coordinates) ||
        coordinates.length !== 2 ||
        !Number.isFinite(coordinates[0]) ||
        !Number.isFinite(coordinates[1]) ||
        coordinates[0] < -180 ||
        coordinates[0] > 180 ||
        coordinates[1] < -90 ||
        coordinates[1] > 90
      ) {
        localStorage.removeItem(key);
        return null;
      }

      return coordinates;
    } catch (error) {
      localStorage.removeItem(key);
      console.warn("Could not read the locally saved home location:", error.message || error);
      return null;
    }
  }

  function saveHomeFireZone(userId, coordinates) {
    const save = async () => {
      const client = getSupabaseClient();
      if (!client) return;
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (!data.session || data.session.user.id !== userId) return;
      await window.profileAddress.saveFireZone(data.session, coordinates);
    };

    save().catch(error => {
      console.error("Could not save home fire-zone severity to the profile:", error.message || error);
    });
  }

  async function saveConfirmedHomeSelection(userId, selection) {
    const client = getSupabaseClient();
    if (!client) return;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!data.session || data.session.user.id !== userId) return;

   
    await window.profileAddress.saveFireZone(data.session, selection.coordinates);
  }

  window.initLocalHouseMarker = map => {
    let marker = null;
    let pendingSelection = null;
    let activeUserId = null;
    const icon = L.divIcon({
      className: "buildsj-home-marker-icon",
      html: '<span class="buildsj-home-marker" role="img" aria-label="Your home location"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.8 12 3l9 7.8v9.7a.5.5 0 0 1-.5.5h-5.8v-6h-5.4v6H3.5a.5.5 0 0 1-.5-.5z"/></svg></span>',
      iconSize: [42, 48],
      iconAnchor: [21, 44],
      popupAnchor: [0, -42],
    });

    const confirmation = document.createElement("dialog");
    confirmation.className = "buildsj-home-confirmation";
    confirmation.setAttribute("aria-labelledby", "buildsj-home-confirmation-title");
    confirmation.setAttribute("aria-describedby", "buildsj-home-confirmation-description");
    confirmation.innerHTML = `
      <form method="dialog" class="buildsj-home-confirmation-content">
        <h2 id="buildsj-home-confirmation-title">Save this as your home?</h2>
        <p id="buildsj-home-confirmation-description">
          We'll keep this marker's location in this browser and save its hazard zone to your profile. We won't save this location as a street address.
        </p>
        <div class="buildsj-home-confirmation-actions">
          <button type="button" class="buildsj-home-cancel">Not now</button>
          <button type="button" class="buildsj-home-save">Save as home</button>
        </div>
      </form>
    `;
    document.body.appendChild(confirmation);

    confirmation.querySelector(".buildsj-home-cancel").addEventListener("click", () => {
      confirmation.close("cancel");
    });
    confirmation.querySelector(".buildsj-home-save").addEventListener("click", () => {
      confirmation.close("save");
    });
    confirmation.addEventListener("close", () => {
      const selection = pendingSelection;
      pendingSelection = null;
      if (confirmation.returnValue !== "save" || !selection || !activeUserId) return;

      showLocation(selection.coordinates, selection.marker, false);
      try {
        localStorage.setItem(
          locationStorageKey(activeUserId),
          JSON.stringify({ coordinates: selection.coordinates })
        );
      } catch (error) {
        console.warn("Could not save the home location in this browser:", error.message || error);
      }
      saveConfirmedHomeSelection(activeUserId, selection).catch(error => {
        console.error("Could not save the confirmed home address and fire-zone severity:", error.message || error);
      });
    });

    const showLocation = (coordinates, selectedMarker, shouldSaveFireZone = true) => {
      const [lng, lat] = coordinates;
      if (marker && marker !== selectedMarker) map.removeLayer(marker);

      marker = selectedMarker || L.marker([lat, lng], {
          icon,
          keyboard: true,
          title: "Your home location, saved for your account",
          alt: "Your home location",
          zIndexOffset: 1000,
        }).addTo(map);
      marker.options.isLocalHouseMarker = true;
      marker.setIcon(icon); 
      marker.options.title = "Your home location, saved for your account";
      if (marker.getElement()) marker.getElement().title = marker.options.title;
      marker.bindPopup("Home Location");
      marker.bindTooltip("Home Location", {
        direction: "top",
        offset: [0, -34],
      });
      if (shouldSaveFireZone) saveHomeFireZone(activeUserId, coordinates);
    };

    const clearLocationMarker = () => {
      if (!marker) return;
      map.removeLayer(marker);
      marker = null;
    };

    const setActiveUser = session => {
      const userId = session && session.user && session.user.id;
      if (userId === activeUserId) return;

      pendingSelection = null;
      if (confirmation.open) confirmation.close("cancel");
      clearLocationMarker();
      activeUserId = userId || null;
      if (!activeUserId) return;

      try {
        const savedCoordinates = readLocation(activeUserId);
        if (savedCoordinates) showLocation(savedCoordinates);
      } catch (error) {
        console.warn("Could not restore the account's home location:", error.message || error);
      }
    };

    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch (error) {
      console.warn("Could not clear the unassigned home location:", error.message || error);
    }

    const client = getSupabaseClient();
    if (client) {
      let authEventVersion = 0;
      client.auth.onAuthStateChange((_event, session) => {
        authEventVersion += 1;
        setActiveUser(session);
      });

      const initialAuthEventVersion = authEventVersion;
      client.auth.getSession()
        .then(({ data, error }) => {
          if (error) throw error;
          if (initialAuthEventVersion === authEventVersion) setActiveUser(data.session);
        })
        .catch(error => {
          console.error("Could not check the signed-in account for its home location:", error.message || error);
        });
    }

    window.addEventListener("map-address-selected", event => {
      if (!activeUserId) return;
      const coordinates = event.detail && event.detail.coordinates;
      if (
        !Array.isArray(coordinates) ||
        coordinates.length !== 2 ||
        !coordinates.every(Number.isFinite) ||
        coordinates[0] < -180 ||
        coordinates[0] > 180 ||
        coordinates[1] < -90 ||
        coordinates[1] > 90
      ) {
        return;
      }

      pendingSelection = {
        address: typeof event.detail.address === "string" ? event.detail.address.trim() : "",
        coordinates,
        marker: event.detail.marker,
      };
      if (!confirmation.open) {
        confirmation.returnValue = "";
        confirmation.showModal();
      }
    });
  };
})();
