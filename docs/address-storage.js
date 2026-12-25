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
    const selectors = [["id", session.user.id], ["email", session.user.email]]
      .filter(([, value]) => value);
    let updateError = null;

    for (const [column, value] of selectors) {
      let query = supabaseClient.from("profiles").update({ fire_zone: fireZone });
      query = column === "id" ? query.eq(column, value) : query.ilike(column, value);
      const { data, error } = await query.select("id").limit(1);
      if (error) {
        updateError = updateError || error;
        continue;
      }
      if (data && data.length > 0) return fireZone;
    }

    if (updateError) throw updateError;

    const { error } = await supabaseClient.from("profiles").insert({
      id: session.user.id,
      email: session.user.email,
      fire_zone: fireZone,
    });
    if (error) throw error;

    return fireZone;
  }

  async function save(session, coordinates) {
    if (validCoordinates(coordinates) && window.addressLookup?.isInDistrict10) {
      const inDistrict10 = await window.addressLookup.isInDistrict10(coordinates);
      if (!inDistrict10) return { neighborhood: null, outsideDistrict10: true };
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

    const selectors = [["id", session.user.id], ["email", session.user.email]]
      .filter(([, value]) => value);
    let updateError = null;

    for (const [column, value] of selectors) {
      let query = supabaseClient.from("profiles").update(changes);
      query = column === "id" ? query.eq(column, value) : query.ilike(column, value);
      const { data, error } = await query.select("id").limit(1);
      if (error) {
        updateError = updateError || error;
        continue;
      }
      if (data && data.length > 0) {
        return { neighborhood: changes.neighborhood || null };
      }
    }

    if (updateError) throw updateError;

    const newProfile = {
      id: session.user.id,
      email: session.user.email,
    };
    if (changes.neighborhood !== undefined) newProfile.neighborhood = changes.neighborhood;
    if (changes.fire_zone !== undefined) newProfile.fire_zone = changes.fire_zone;

    const { error } = await supabaseClient.from("profiles").insert(newProfile);
    if (error) throw error;

    return { neighborhood: changes.neighborhood || null };
  }

  window.profileAddress = { save, saveFireZone, neighborhoodFor: findNeighborhood };
})();
