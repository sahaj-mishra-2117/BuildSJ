(() => {
    const panels = Array.from(document.querySelectorAll("[data-neighborhood-progress]"));
    if (!panels.length) return;

    const knownFireZones = new Set(["Very High", "High", "Moderate", "Non-Hazard"]);

    function cleanNeighborhood(value) {
        return String(value ?? "").trim().replace(/\s+NA$/i, "").trim();
    }

    async function loadCurrentProfileContext() {
        try {
            const { data: authData, error: authError } = await supabaseClient.auth.getSession();
            if (authError) throw authError;
            if (!authData.session) {
                return { available: true, signedIn: false, neighborhood: "", fireZone: "" };
            }

            const { data, error } = await supabaseClient
                .from("profiles")
                .select("neighborhood, fire_zone")
                .eq("id", authData.session.user.id)
                .maybeSingle();
            if (error) throw error;

            const fireZone = String(data?.fire_zone ?? "").trim();
            return {
                available: true,
                signedIn: true,
                neighborhood: cleanNeighborhood(data?.neighborhood),
                fireZone: knownFireZones.has(fireZone) ? fireZone : ""
            };
        } catch (error) {
            console.error("Could not load your saved neighborhood and fire-hazard category:", error.message || error);
            return { available: false, signedIn: false, neighborhood: "", fireZone: "" };
        }
    }

    function renderHomeRisk(context) {
        const panel = document.querySelector("[data-home-risk]");
        if (!panel) return;

        const title = panel.querySelector("[data-home-risk-title]");
        const description = panel.querySelector("[data-home-risk-description]");

        if (!context.available) {
            title.textContent = "Home-area information unavailable";
            description.textContent =
                "We couldn't load your saved home-area information. Open the map to check it directly.";
        } else if (!context.signedIn) {
            title.textContent = "Check your home area";
            description.textContent =
                "Sign in and save a preferred address to see the approximate mapped fire-hazard category nearest it.";
        } else if (context.fireZone) {
            title.textContent = `Mapped category near your address: ${context.fireZone}`;
            description.textContent =
                "Approximate CAL FIRE hazard category associated with your saved address. Confirm the boundary on the emergency map.";
        } else {
            title.textContent = "No mapped category saved yet";
            description.textContent =
                "Re-select your preferred address in the checklist or save a home marker on the map to store its mapped category.";
        }
    }

    function renderPersonalStatus(panel, entries, context) {
        const personal = panel.querySelector("[data-neighborhood-personal]");
        if (!personal) return;

        personal.hidden = true;
        personal.textContent = "";
        if (!context.available || !context.signedIn) return;
        if (!context.neighborhood) {
            personal.textContent =
                "Save a preferred address to see your neighborhood's position on the board.";
            personal.hidden = false;
            return;
        }

        const ownEntry = entries.find(entry =>
            entry.neighborhood.toLocaleLowerCase() === context.neighborhood.toLocaleLowerCase()
        );
        if (!ownEntry) return;

        if (ownEntry.completed === 0) {
            personal.textContent =
                `${ownEntry.neighborhood} has no completed checklists on the board yet. Complete yours to add the first.`;
        } else if (ownEntry.rank === 1) {
            const tiedEntry = entries.find(entry =>
                entry !== ownEntry && entry.completed === ownEntry.completed
            );
            personal.textContent = tiedEntry
                ? `${ownEntry.neighborhood} is tied for the lead with ${tiedEntry.neighborhood}.`
                : `${ownEntry.neighborhood} currently leads the board.`;
        } else {
            const nextEntry = entries.find(entry => entry.completed > ownEntry.completed);
            const gap = nextEntry ? nextEntry.completed - ownEntry.completed : 0;
            personal.textContent = nextEntry
                ? `${ownEntry.neighborhood} is #${ownEntry.rank}. ${gap} more ` +
                    `${gap === 1 ? "completed checklist would" : "completed checklists would"} ` +
                    `tie it with ${nextEntry.neighborhood}.`
                : `${ownEntry.neighborhood} is #${ownEntry.rank} on the board.`;
        }
        personal.hidden = false;
    }

    function render(panel, rows, context) {
        const total = panel.querySelector("[data-neighborhood-total]");
        const summary = panel.querySelector("[data-neighborhood-summary]");
        const status = panel.querySelector("[data-neighborhood-status]");
        const chart = panel.querySelector("[data-neighborhood-chart]");
        const list = panel.querySelector("[data-neighborhood-list]");

        list.replaceChildren();
        chart.hidden = true;

        const entries = (rows || [])
            .map(row => ({
                neighborhood: cleanNeighborhood(row.neighborhood),
                completed: Number(row.completed) || 0
            }))
            .filter(entry =>
                entry.neighborhood &&
                Number.isSafeInteger(entry.completed) &&
                entry.completed > 0
            );

        if (context.available && context.signedIn && context.neighborhood) {
            const isOnBoard = entries.some(entry =>
                entry.neighborhood.toLocaleLowerCase() === context.neighborhood.toLocaleLowerCase()
            );
            if (!isOnBoard) {
                entries.push({ neighborhood: context.neighborhood, completed: 0 });
            }
        }

        entries.sort((a, b) =>
            b.completed - a.completed ||
            a.neighborhood.localeCompare(b.neighborhood)
        );

        const completedTotal = entries.reduce((sum, entry) => sum + entry.completed, 0);
        total.textContent = String(completedTotal);
        summary.textContent =
            `completed checklists across ${entries.length} ` +
            `${entries.length === 1 ? "neighborhood" : "neighborhoods"}`;

        if (!entries.length) {
            status.textContent =
                "Finish every checklist item and save a preferred address to add your neighborhood.";
            renderPersonalStatus(panel, entries, context);
            return;
        }

        const highest = entries[0].completed;
        let currentRank = 0;
        let previousCount = null;
        entries.forEach((entry, index) => {
            if (entry.completed !== previousCount) {
                currentRank = index + 1;
                previousCount = entry.completed;
            }
            entry.rank = currentRank;

            const isCurrentNeighborhood =
                context.available &&
                context.signedIn &&
                entry.neighborhood.toLocaleLowerCase() === context.neighborhood.toLocaleLowerCase();
            const item = document.createElement("li");
            item.className = "neighborhood-chart-row";
            if (isCurrentNeighborhood) item.classList.add("is-current-neighborhood");
            item.setAttribute(
                "aria-label",
                `Rank ${currentRank}, ${entry.neighborhood}: ${entry.completed} ` +
                `completed ${entry.completed === 1 ? "checklist" : "checklists"}` +
                (isCurrentNeighborhood ? ", your neighborhood" : "")
            );

            const head = document.createElement("div");
            head.className = "neighborhood-chart-row-head";

            const rankNumber = document.createElement("span");
            rankNumber.className = "neighborhood-chart-rank";
            rankNumber.setAttribute("aria-hidden", "true");
            rankNumber.textContent = String(currentRank);

            const name = document.createElement("span");
            name.className = "neighborhood-chart-name";
            const nameText = document.createElement("span");
            nameText.className = "neighborhood-chart-name-text";
            nameText.textContent = entry.neighborhood;
            name.appendChild(nameText);
            if (isCurrentNeighborhood) {
                const marker = document.createElement("span");
                marker.className = "neighborhood-chart-you";
                marker.textContent = "Your neighborhood";
                name.appendChild(marker);
            }

            const count = document.createElement("strong");
            count.className = "neighborhood-chart-value";
            count.textContent = String(entry.completed);

            head.append(rankNumber, name, count);

            const track = document.createElement("div");
            track.className = "neighborhood-chart-track";
            track.setAttribute("aria-hidden", "true");

            const bar = document.createElement("span");
            bar.className = "neighborhood-chart-bar";
            const percentage = highest > 0
                ? Math.round((entry.completed / highest) * 100)
                : 0;
            bar.style.setProperty("--bar", `${percentage}%`);
            track.appendChild(bar);

            item.append(head, track);
            list.appendChild(item);
        });

        chart.hidden = false;
        status.textContent =
            "Only fully completed checklists with a saved neighborhood are counted. No names are shown.";
        renderPersonalStatus(panel, entries, context);
    }

    async function refresh() {
        const context = await loadCurrentProfileContext();
        renderHomeRisk(context);

        try {
            const { data, error } = await supabaseClient.rpc(
                "get_neighborhood_completed_checklist_counts"
            );
            if (error) throw error;

            panels.forEach(panel => render(panel, data, context));
        } catch (error) {
            console.error("Could not load neighborhood completion totals:", error.message || error);
            panels.forEach(panel => {
                panel.querySelector("[data-neighborhood-total]").textContent = "—";
                panel.querySelector("[data-neighborhood-summary]").textContent =
                    "Neighborhood totals are temporarily unavailable.";
                panel.querySelector("[data-neighborhood-status]").textContent =
                    "Please refresh the page to try again.";
                panel.querySelector("[data-neighborhood-list]").replaceChildren();
                panel.querySelector("[data-neighborhood-chart]").hidden = true;
                const personal = panel.querySelector("[data-neighborhood-personal]");
                if (personal) {
                    personal.hidden = true;
                    personal.textContent = "";
                }
            });
        }
    }

    window.neighborhoodProgress = { refresh };
    window.addEventListener("profile-neighborhood-updated", refresh);
    supabaseClient.auth.onAuthStateChange(() => window.setTimeout(refresh, 0));
    refresh();
})();
