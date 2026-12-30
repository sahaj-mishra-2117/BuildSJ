(() => {
  /* Neighborhood and fire-zone lookups come from the local address index
     (address-lookup.js), which stores both for every address point. That keeps
     the multi-megabyte boundary files out of the save path entirely.
     The street address itself stays in the browser and is never sent here. */

  function validCoordinates(coordinates) {
    return Array.isArray(coordinates) &&
      coordinates.length >= 2 &&
      Number.isFinite(Number(coordinates[0])) &&
      Number.isFinite(Number(coordinates[1]));
  }

  async function findNeighborhood(coordinates) {
    if (!validCoordinates(coordinates) || !window.addressLookup) return null;
    try {
      return await window.addressLookup.neighborhoodFor(coordinates);
    } catch (error) {
      console.warn("Could not look up the neighborhood:", error.message || error);
      return null;
    }
  }

  async function findFireZone(coordinates) {
    if (!validCoordinates(coordinates)) return null;
    if (!window.addressLookup) throw new Error("Address lookup is unavailable.");
    try {
      return await window.addressLookup.fireZoneFor(coordinates);
    } catch (error) {
      console.warn("Could not look up the fire hazard zone:", error.message || error);
      throw error;
    }
  }

  async function saveFireZone(session, coordinates) {
    const fireZone = await findFireZone(coordinates);
    const { data, error } = await supabaseClient
      .from("profiles")
      .update({ fire_zone: fireZone })
      .eq("id", session.user.id)
      .select("id")
      .limit(1);
    if (error) throw error;
    if (data && data.length > 0) return fireZone;

    const { error: insertError } = await supabaseClient.from("profiles").insert({
      id: session.user.id,
      email: session.user.email,
      fire_zone: fireZone,
    });
    if (insertError) throw insertError;

    return fireZone;
  }

  async function save(session, coordinates) {
    if (validCoordinates(coordinates) && window.addressLookup?.isInDistrict10) {
      const inDistrict10 = await window.addressLookup.isInDistrict10(coordinates);
      if (!inDistrict10) {
        const { error: clearError } = await supabaseClient
          .from("profiles")
          .update({ neighborhood: null, fire_zone: null })
          .eq("id", session.user.id);
        if (clearError) throw clearError;
        return { neighborhood: null, outsideDistrict10: true };
      }
    }

    const changes = {};
    if (Array.isArray(coordinates)) {
      changes.neighborhood = await findNeighborhood(coordinates);
      try {
        changes.fire_zone = await findFireZone(coordinates);
      } catch (error) {
        console.warn("Could not look up the fire hazard zone:", error.message || error);
      }
    }

    const { data, error } = await supabaseClient
      .from("profiles")
      .update(changes)
      .eq("id", session.user.id)
      .select("id")
      .limit(1);
    if (error) throw error;
    if (data && data.length > 0) {
      return { neighborhood: changes.neighborhood || null };
    }

    const newProfile = {
      id: session.user.id,
      email: session.user.email,
    };
    if (changes.neighborhood !== undefined) newProfile.neighborhood = changes.neighborhood;
    if (changes.fire_zone !== undefined) newProfile.fire_zone = changes.fire_zone;

    const { error: insertError } = await supabaseClient.from("profiles").insert(newProfile);
    if (insertError) throw insertError;

    return { neighborhood: changes.neighborhood || null };
  }

  window.profileAddress = { save, saveFireZone };
})();
