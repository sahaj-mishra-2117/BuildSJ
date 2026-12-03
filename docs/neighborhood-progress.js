(() => {
    const panels = Array.from(document.querySelectorAll("[data-neighborhood-progress]"));
    if (!panels.length) return;

    function render(panel, rows) {
        const total = panel.querySelector("[data-neighborhood-total]");
        const summary = panel.querySelector("[data-neighborhood-summary]");
        const status = panel.querySelector("[data-neighborhood-status]");
        const chart = panel.querySelector("[data-neighborhood-chart]");
        const list = panel.querySelector("[data-neighborhood-list]");
        const axis = panel.querySelector("[data-neighborhood-axis]");

        list.replaceChildren();
        axis.replaceChildren();
        chart.hidden = true;

        const entries = (rows || [])
            .map(row => ({
                neighborhood: String(row.neighborhood ?? "").trim().replace(/\s+NA$/i, "").trim(),
                completed: Number(row.completed) || 0
            }))
            .filter(entry =>
                entry.neighborhood &&
                Number.isSafeInteger(entry.completed) &&
                entry.completed > 0
            )
            .sort((a, b) =>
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

            const item = document.createElement("li");
            item.className = "neighborhood-chart-row";
            item.setAttribute(
                "aria-label",
                `Rank ${currentRank}, ${entry.neighborhood}: ${entry.completed} ` +
                `completed ${entry.completed === 1 ? "checklist" : "checklists"}`
            );

            const head = document.createElement("div");
            head.className = "neighborhood-chart-row-head";

            const rankNumber = document.createElement("span");
            rankNumber.className = "neighborhood-chart-rank";
            rankNumber.setAttribute("aria-hidden", "true");
            rankNumber.textContent = String(currentRank);

            const name = document.createElement("span");
            name.className = "neighborhood-chart-name";
            name.textContent = entry.neighborhood;

            const count = document.createElement("strong");
            count.className = "neighborhood-chart-value";
            count.textContent = String(entry.completed);

            head.append(rankNumber, name, count);

            const track = document.createElement("div");
            track.className = "neighborhood-chart-track";
            track.setAttribute("aria-hidden", "true");

            const bar = document.createElement("span");
            bar.className = "neighborhood-chart-bar";
            bar.style.setProperty(
                "--bar",
                `${Math.round((entry.completed / highest) * 100)}%`
            );
            track.appendChild(bar);

            item.append(head, track);
            list.appendChild(item);
        });

        const zero = document.createElement("span");
        zero.textContent = "0";
        const maximum = document.createElement("span");
        maximum.textContent = `${highest} ${highest === 1 ? "checklist" : "checklists"}`;
        axis.append(zero, maximum);

        chart.hidden = false;
        status.textContent =
            "Only fully completed checklists with a saved neighborhood are counted. No names are shown.";
    }

    async function refresh() {
        try {
            const { data, error } = await supabaseClient.rpc(
                "get_neighborhood_completed_checklist_counts"
            );
            if (error) throw error;

            panels.forEach(panel => render(panel, data));
        } catch (error) {
            console.error("Could not load neighborhood completion totals:", error.message || error);
            panels.forEach(panel => {
                panel.querySelector("[data-neighborhood-total]").textContent = "—";
                panel.querySelector("[data-neighborhood-summary]").textContent =
                    "Neighborhood totals are temporarily unavailable.";
                panel.querySelector("[data-neighborhood-status]").textContent =
                    "Please refresh the page to try again.";
                panel.querySelector("[data-neighborhood-list]").replaceChildren();
                panel.querySelector("[data-neighborhood-axis]").replaceChildren();
                panel.querySelector("[data-neighborhood-chart]").hidden = true;
            });
        }
    }

    window.neighborhoodProgress = { refresh };
    window.addEventListener("profile-neighborhood-updated", refresh);
    refresh();
})();
