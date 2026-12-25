(() => {
    const panels = Array.from(document.querySelectorAll("[data-neighborhood-progress]"));
    if (!panels.length) return;

    const knownFireZones = new Set(["Very High", "High", "Moderate", "Non-Hazard"]);

    function getSupabaseClient() {
        try {
            return typeof supabaseClient === "undefined" ? null : supabaseClient;
        } catch (error) {
            return null;
        }
    }

    // ---- Pie chart settings ----
    const SVG_NS = "http://www.w3.org/2000/svg";
    const PIE_COLORS = [
        { fill: "var(--brand-950)", text: "var(--surface)" },
        { fill: "var(--brand-800)", text: "var(--surface)" },
        { fill: "var(--brand-600)", text: "var(--surface)" },
        { fill: "var(--chart-rust)", text: "var(--brand-950)" },
        { fill: "var(--chart-stone)", text: "var(--ink-contrast)" },
        { fill: "var(--chart-clay)", text: "var(--brand-950)" }
    ];

    function cleanNeighborhood(value) {
        return String(value ?? "").trim().replace(/\s+n\.?a\.?c?\.?$/i, "").trim();
    }

    let checklistItemCountPromise = null;

    function getChecklistItemCount() {
        if (checklistItemCountPromise) return checklistItemCountPromise;

        const domItems = document.querySelectorAll("#checklist input.task-item").length;
        if (domItems) {
            checklistItemCountPromise = Promise.resolve(domItems);
            return checklistItemCountPromise;
        }

        checklistItemCountPromise = fetch("checklist.html")
            .then(response => {
                if (!response.ok) {
                    throw new Error(`Checklist page unavailable (${response.status}).`);
                }
                return response.text();
            })
            .then(html => {
                const doc = new DOMParser().parseFromString(html, "text/html");
                const itemCount = doc.querySelectorAll("#checklist input.task-item").length;
                if (!itemCount) throw new Error("The checklist page has no items.");
                return itemCount;
            })
            .catch(error => {
                console.warn("Could not count checklist items:", error.message || error);
                checklistItemCountPromise = null;
                return 0;
            });

        return checklistItemCountPromise;
    }

    function updateChecklistCtas(context) {
        document.querySelectorAll("[data-checklist-cta]").forEach(cta => {
            cta.textContent = context.checklistComplete
                ? "Review your Checklist"
                : "Start your Checklist";
            cta.removeAttribute("data-cta-pending");
        });
    }

    function formatPeople(count) {
        return `${count} ${count === 1 ? "person" : "people"}`;
    }

    const legacyChecklistItemIds = {
        check_item11: "check_item10",
        check_item12: "check_item11",
        check_item13: "check_item12",
        check_item14: "check_item13",
        check_item15: "check_item14",
        check_item16: "check_item15",
        check_item18: "check_item16",
        check_item19: "check_item17",
        check_item20: "check_item18",
        check_item22: "check_item19"
    };

    function localChecklistComplete(itemCount) {
        if (!Number.isSafeInteger(itemCount) || itemCount <= 0) return false;
        let completed = 0;
        for (let number = 1; number <= itemCount; number += 1) {
            const id = `check_item${number}`;
            let value = null;
            try {
                value = localStorage.getItem(`buildSJ.checklist.${id}`);
            } catch (error) {
                return false;
            }
            if (value !== "true" && value !== "false") {
                const oldId = Object.keys(legacyChecklistItemIds)
                    .find(key => legacyChecklistItemIds[key] === id);
                if (oldId) {
                    try {
                        value = localStorage.getItem(`buildSJ.checklist.${oldId}`);
                    } catch (error) {
                        return false;
                    }
                }
            }
            if (value === "true") completed += 1;
        }
        return completed >= itemCount;
    }

    async function loadCurrentProfileContext() {
        try {
            const client = getSupabaseClient();
            if (!client) throw new Error("Supabase is not available.");
            const { data: authData, error: authError } = await client.auth.getSession();
            if (authError) throw authError;
            if (!authData.session) {
                const itemCount = await getChecklistItemCount();
                return {
                    available: true,
                    signedIn: false,
                    neighborhood: "",
                    fireZone: "",
                    checklistComplete: localChecklistComplete(itemCount)
                };
            }

            const { data, error } = await client
                .from("profiles")
                .select("neighborhood, fire_zone, checklist_answers, checked_in")
                .eq("id", authData.session.user.id)
                .maybeSingle();
            if (error) throw error;

            const fireZone = String(data?.fire_zone ?? "").trim();
            const answers = data?.checklist_answers;
            const answerMap = answers && typeof answers === "object" && !Array.isArray(answers)
                ? answers
                : {};
            const completedAnswers = Object.keys(answerMap).filter(key =>
                /^check_item\d+$/.test(key) && answerMap[key] === true
            ).length;
            const itemCount = await getChecklistItemCount();
            const checklistComplete = data?.checked_in === true ||
                (itemCount > 0 && completedAnswers >= itemCount);
            return {
                available: true,
                signedIn: true,
                neighborhood: cleanNeighborhood(data?.neighborhood),
                fireZone: knownFireZones.has(fireZone) ? fireZone : "",
                checklistComplete
            };
        } catch (error) {
            console.error("Could not load your saved neighborhood and fire-hazard category:", error.message || error);
            return {
                available: false,
                signedIn: false,
                neighborhood: "",
                fireZone: "",
                checklistComplete: false
            };
        }
    }

    // ---- Pie chart helpers ----
    function polarPoint(cx, cy, radius, angle) {
        return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
    }

    function buildPieSlices(entries, currentNeighborhood) {
        const positive = entries.filter(entry => entry.completed > 0);
        const current = currentNeighborhood.toLocaleLowerCase();
        return positive.map(entry => ({
            label: entry.neighborhood,
            value: entry.completed,
            isCurrent: !!current && entry.neighborhood.toLocaleLowerCase() === current
        }));
    }

    function assignPiePercentages(slices, total) {
        const remainders = slices.map((slice, index) => {
            const exactPercent = (slice.value / total) * 100;
            slice.percent = Math.floor(exactPercent);
            return { index, remainder: exactPercent - slice.percent };
        });
        const remaining = 100 - slices.reduce((sum, slice) => sum + slice.percent, 0);

        remainders
            .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
            .slice(0, remaining)
            .forEach(({ index }) => {
                slices[index].percent += 1;
            });
    }

    function setCompletedTotal(element, total) {
        if (!element) return;

        const hasTotal = Number.isSafeInteger(total) && total >= 0;
        element.textContent = hasTotal ? String(total) : "—";
        element.setAttribute(
            "aria-label",
            hasTotal
                ? `${total} completed ${total === 1 ? "checklist" : "checklists"}.`
                : "Completed checklist total is not available yet."
        );
    }

    function setCompletedCaption(element) {
        if (!element) return;
        element.textContent = "";
        element.hidden = true;
    }

    function setChartSummary(element) {
        if (!element) return;
        element.textContent = "";
        element.hidden = true;
    }

    function getPieContainer(panel) {
        let pie = panel.querySelector("[data-neighborhood-pie]");
        if (pie) return pie;

        const list = panel.querySelector("[data-neighborhood-list]");
        if (!list) return null;

        pie = document.createElement("div");
        pie.className = "neighborhood-pie";
        pie.setAttribute("data-neighborhood-pie", "");
        pie.hidden = true;
        list.before(pie);
        return pie;
    }

    function setChartMode(panel, mode) {
        const pieButton = panel.querySelector('[data-chart-mode="pie"]');
        if (mode === "pie" && pieButton?.disabled) return;

        panel.dataset.neighborhoodChartMode = mode;
        const chartHead = panel.querySelector(".neighborhood-chart-head");
        const list = panel.querySelector("[data-neighborhood-list]");
        const pie = panel.querySelector("[data-neighborhood-pie]");
        if (chartHead) chartHead.hidden = mode === "pie";
        if (list) list.hidden = mode === "pie";
        if (pie) pie.hidden = mode !== "pie";

        panel.querySelectorAll("[data-chart-mode]").forEach(button => {
            button.setAttribute("aria-pressed", String(button.dataset.chartMode === mode));
        });
    }

    function getChartSwitch(panel) {
        let chartSwitch = panel.querySelector("[data-neighborhood-chart-switch]");
        if (chartSwitch) return chartSwitch;

        const chart = panel.querySelector("[data-neighborhood-chart]");
        if (!chart) return null;

        if (!panel.dataset.neighborhoodChartMode) {
            panel.dataset.neighborhoodChartMode = "pie";
        }

        chartSwitch = document.createElement("div");
        chartSwitch.className = "neighborhood-chart-switch";
        chartSwitch.setAttribute("data-neighborhood-chart-switch", "");
        chartSwitch.setAttribute("role", "group");
        chartSwitch.setAttribute("aria-label", "Choose chart type");

        [["pie", "Pie chart"], ["bar", "Bar chart"]].forEach(([mode, label]) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "neighborhood-chart-switch-button";
            button.dataset.chartMode = mode;
            button.textContent = label;
            button.setAttribute(
                "aria-pressed",
                String(panel.dataset.neighborhoodChartMode === mode)
            );
            button.addEventListener("click", () => setChartMode(panel, mode));
            chartSwitch.appendChild(button);
        });

        chart.before(chartSwitch);
        return chartSwitch;
    }

    function renderPie(panel, entries, context) {
        const pie = getPieContainer(panel);
        if (!pie) return;

        pie.replaceChildren();
        const slices = buildPieSlices(
            entries,
            context.available && context.signedIn ? context.neighborhood : ""
        );
        const total = slices.reduce((sum, slice) => sum + slice.value, 0);
        if (!total) {
            pie.hidden = true;
            return;
        }
        assignPiePercentages(slices, total);

        const size = 200;
        const cx = size / 2;
        const cy = size / 2;
        const radius = size / 2 - 4;

        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
        svg.setAttribute("class", "neighborhood-pie-svg");
        svg.setAttribute("role", "group");
        svg.setAttribute(
            "aria-label",
            "Pie chart of prepared neighbors by neighborhood: " +
            slices.map(s => `${s.label}, ${s.value} ${s.value === 1 ? "neighbor" : "neighbors"}, ${s.percent}%`).join("; ")
        );
        const alternative = document.createElement("p");
        alternative.className = "visually-hidden";
        alternative.id = `${panel.getAttribute("aria-labelledby") || "neighborhood"}-chart-text`;
        alternative.textContent = `Chart text alternative: ${slices
            .map(slice => `${slice.label}: ${slice.value} of ${total} ${total === 1 ? "neighbor" : "neighbors"}`)
            .join("; ")}.`;
        svg.setAttribute("aria-describedby", alternative.id);
        const tooltip = document.createElement("span");
        tooltip.className = "neighborhood-pie-tooltip";
        tooltip.id = `${alternative.id}-tooltip`;
        tooltip.setAttribute("role", "tooltip");
        tooltip.hidden = true;
        let hoveredSlice = null;
        let focusedSlice = null;
        function updateTooltip() {
            const activeSlice = hoveredSlice || focusedSlice;
            tooltip.hidden = !activeSlice;
            if (activeSlice) {
                tooltip.textContent =
                    `${activeSlice.label}: ${activeSlice.value} of ${total} ` +
                    `${total === 1 ? "neighbor" : "neighbors"}`;
                // Match the info block to the hovered slice color.
                tooltip.style.background = activeSlice.color;
                tooltip.style.color = activeSlice.textColor;
            }
        }

        let angle = -Math.PI / 2; // start at 12 o'clock
        slices.forEach((slice, index) => {
            const fraction = slice.value / total;
            const colors = PIE_COLORS[index % PIE_COLORS.length];
            slice.color = colors.fill;
            slice.textColor = colors.text;

            let shape;
            let middleAngle;
            if (fraction >= 0.9999) {
                // A single slice can't be drawn as an arc, so use a full circle
                shape = document.createElementNS(SVG_NS, "circle");
                shape.setAttribute("cx", cx);
                shape.setAttribute("cy", cy);
                shape.setAttribute("r", radius);
                middleAngle = angle + Math.PI;
            } else {
                const sliceAngle = fraction * 2 * Math.PI;
                const end = angle + sliceAngle;
                middleAngle = angle + sliceAngle / 2;
                const [x1, y1] = polarPoint(cx, cy, radius, angle);
                const [x2, y2] = polarPoint(cx, cy, radius, end);
                const largeArc = fraction > 0.5 ? 1 : 0;
                shape = document.createElementNS(SVG_NS, "path");
                shape.setAttribute(
                    "d",
                    `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`
                );
                angle = end;
            }

            shape.style.animationDelay = `${Math.min(index * 25, 150)}ms`;
            shape.setAttribute("fill", colors.fill);
            shape.setAttribute(
                "class",
                "neighborhood-pie-slice" + (slice.isCurrent ? " is-current-neighborhood" : "")
            );
            shape.setAttribute("tabindex", "0");
            shape.setAttribute("role", "img");
            shape.setAttribute("aria-label", `${slice.label}: ${slice.value} of ${total} ${total === 1 ? "neighbor" : "neighbors"}`);
            shape.setAttribute("aria-describedby", tooltip.id);
            shape.addEventListener("mouseenter", () => {
                hoveredSlice = slice;
                updateTooltip();
            });
            shape.addEventListener("mouseleave", () => {
                if (hoveredSlice === slice) hoveredSlice = null;
                updateTooltip();
            });
            shape.addEventListener("focus", () => {
                focusedSlice = slice;
                updateTooltip();
            });
            shape.addEventListener("blur", () => {
                if (focusedSlice === slice) focusedSlice = null;
                updateTooltip();
            });
            svg.appendChild(shape);

            const percentageText = `${slice.percent}%`;
            const labelRadius = radius * 0.62;
            const availableArc = 2 * Math.PI * labelRadius * fraction;
            if (availableArc >= percentageText.length * 8 + 8) {
                const [x, y] = polarPoint(cx, cy, labelRadius, middleAngle);
                const label = document.createElementNS(SVG_NS, "text");
                label.setAttribute("x", x);
                label.setAttribute("y", y);
                label.setAttribute("class", "neighborhood-pie-percentage");
                label.setAttribute("fill", colors.text);
                label.setAttribute("text-anchor", "middle");
                label.setAttribute("dominant-baseline", "central");
                label.setAttribute("aria-hidden", "true");
                label.textContent = percentageText;
                svg.appendChild(label);
            }
        });

        const legend = document.createElement("ul");
        legend.className = "neighborhood-pie-legend";
        legend.tabIndex = 0;
        legend.setAttribute("aria-label", "Scrollable neighborhood legend");
        slices.forEach(slice => {
            const item = document.createElement("li");
            if (slice.isCurrent) item.classList.add("is-current-neighborhood");

            const swatch = document.createElement("span");
            swatch.className = "neighborhood-pie-swatch";
            swatch.style.backgroundColor = slice.color;
            swatch.setAttribute("aria-hidden", "true");

            const label = document.createElement("span");
            label.className = "neighborhood-pie-label";
            label.textContent = slice.label;

            const value = document.createElement("strong");
            value.textContent = `${formatPeople(slice.value)} · ${slice.percent}%`;

            item.append(swatch, label, value);
            legend.appendChild(item);
        });

        pie.append(svg, tooltip, legend, alternative);
        pie.hidden = false;
    }

    function renderPersonalStatus(panel, entries, context) {
        const personal = panel.querySelector("[data-neighborhood-personal]");
        if (!personal) return;

        personal.hidden = true;
        personal.textContent = "";
        if (!context.available || !context.signedIn) return;
        if (!context.neighborhood) {
            personal.textContent =
                "Add your address to see your neighborhood on the board.";
            personal.hidden = false;
            return;
        }

        const ownEntry = entries.find(entry =>
            entry.neighborhood.toLocaleLowerCase() === context.neighborhood.toLocaleLowerCase()
        );
        if (!ownEntry) return;

        if (ownEntry.completed === 0) {
            personal.textContent =
                `${ownEntry.neighborhood} has no completed checklists yet. Finish yours to put it on the board.`;
        } else if (ownEntry.rank === 1) {
            const tiedEntry = entries.find(entry =>
                entry !== ownEntry && entry.completed === ownEntry.completed
            );
            personal.textContent = tiedEntry
                ? `${ownEntry.neighborhood} is tied for first with ${tiedEntry.neighborhood}.`
                : `${ownEntry.neighborhood} is in first place.`;
        } else {
            const nextEntry = entries.find(entry => entry.completed > ownEntry.completed);
            const gap = nextEntry ? nextEntry.completed - ownEntry.completed : 0;
            personal.textContent = nextEntry
                ? `${ownEntry.neighborhood} is #${ownEntry.rank}. ${gap} more ` +
                    `checklist${gap === 1 ? "" : "s"} would put it even with ${nextEntry.neighborhood}.`
                : `${ownEntry.neighborhood} is #${ownEntry.rank} on the board.`;
        }
        personal.hidden = false;
    }

    function render(panel, rows, context) {
        const total = panel.querySelector("[data-neighborhood-total]");
        const caption = panel.querySelector("[data-neighborhood-caption]");
        const summary = panel.querySelector("[data-neighborhood-summary]");
        const status = panel.querySelector("[data-neighborhood-status]");
        const chart = panel.querySelector("[data-neighborhood-chart]");
        const list = panel.querySelector("[data-neighborhood-list]");
        const chartSwitch = getChartSwitch(panel);

        setCompletedTotal(total, null);
        setCompletedCaption(caption, null);
        setChartSummary(summary, []);
        list.replaceChildren();
        chart.hidden = true;
        if (chartSwitch) chartSwitch.hidden = true;
        const existingPie = panel.querySelector("[data-neighborhood-pie]");
        if (existingPie) existingPie.hidden = true;

        const merged = new Map();
        (rows || []).forEach(row => {
            const neighborhood = cleanNeighborhood(row.neighborhood);
            const completed = Number(row.completed) || 0;
            if (!neighborhood || !Number.isSafeInteger(completed) || completed <= 0) return;
            const key = neighborhood.toLocaleLowerCase();
            const existing = merged.get(key);
            if (existing) {
                existing.completed += completed;
            } else {
                merged.set(key, { neighborhood, completed });
            }
        });
        const entries = Array.from(merged.values());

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

        const ownEntry = context.available && context.signedIn && context.neighborhood
            ? entries.find(entry =>
                entry.neighborhood.toLocaleLowerCase() === context.neighborhood.toLocaleLowerCase()
            )
            : null;
        const completedTotal = entries.reduce((sum, entry) => sum + entry.completed, 0);
        setCompletedTotal(total, completedTotal);
        setCompletedCaption(caption, completedTotal);
        setChartSummary(summary, entries);

        let currentRank = 0;
        let previousCount = null;
        entries.forEach((entry, index) => {
            if (entry.completed !== previousCount) {
                currentRank = index + 1;
                previousCount = entry.completed;
            }
            entry.rank = currentRank;
        });

        if (completedTotal < 2) {
            if (status) {
                status.hidden = false;
                status.textContent = completedTotal === 0
                    ? "Be the first neighbor to finish a checklist, and the chart will grow from there."
                    : "One neighbor has finished a checklist so far. The chart will appear as more neighbors join in.";
            }
            renderPersonalStatus(panel, entries, context);
            return;
        }

        const highest = entries[0].completed;
        const lowest = entries[entries.length - 1].completed;

        // The more completed checklists a neighborhood has, the bolder its row.
        const COUNT_WEIGHTS = [400, 500, 600, 700, 800];
        function countWeight(completed) {
            if (highest <= 0) return 600;
            if (highest === lowest) return 700;
            const ratio = (completed - lowest) / (highest - lowest);
            const step = Math.round(ratio * (COUNT_WEIGHTS.length - 1));
            return COUNT_WEIGHTS[Math.min(COUNT_WEIGHTS.length - 1, Math.max(0, step))];
        }

        entries.forEach((entry, index) => {
            const weight = countWeight(entry.completed);

            const isCurrentNeighborhood =
                context.available &&
                context.signedIn &&
                entry.neighborhood.toLocaleLowerCase() === context.neighborhood.toLocaleLowerCase();
            const item = document.createElement("li");
            item.className = "neighborhood-chart-row";
            if (isCurrentNeighborhood) item.classList.add("is-current-neighborhood");
            item.setAttribute(
                "aria-label",
                `Rank ${entry.rank}, ${entry.neighborhood}: ${entry.completed} ` +
                `completed ${entry.completed === 1 ? "checklist" : "checklists"}` +
                (isCurrentNeighborhood ? ", your neighborhood" : "")
            );

            const head = document.createElement("div");
            head.className = "neighborhood-chart-row-head";

            const rankNumber = document.createElement("span");
            rankNumber.className = "neighborhood-chart-rank";
            rankNumber.setAttribute("aria-hidden", "true");
            rankNumber.textContent = String(entry.rank);
            rankNumber.style.fontWeight = String(Math.max(400, weight - 100));

            const name = document.createElement("span");
            name.className = "neighborhood-chart-name";
            const nameText = document.createElement("span");
            nameText.className = "neighborhood-chart-name-text";
            nameText.textContent = entry.neighborhood;
            nameText.style.fontWeight = String(weight);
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
            count.style.fontWeight = String(weight);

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
        renderPie(panel, entries, context);
        if (chartSwitch) {
            chartSwitch.hidden = false;
            const pieButton = chartSwitch.querySelector('[data-chart-mode="pie"]');
            if (pieButton) pieButton.disabled = completedTotal === 0;
            if (panel.dataset.neighborhoodChartMode === "pie" && pieButton?.disabled) {
                panel.dataset.neighborhoodChartMode = "bar";
            }
            setChartMode(panel, panel.dataset.neighborhoodChartMode || "pie");
        }
        if (status) {
            status.textContent = "";
            status.hidden = true;
        }
        renderPersonalStatus(panel, entries, context);
    }

    async function refresh() {
        panels.forEach(panel => {
            const status = panel.querySelector("[data-neighborhood-status]");
            if (status) {
                status.hidden = false;
                status.textContent = "Loading neighborhood progress…";
            }
        });

        const context = await loadCurrentProfileContext();
        updateChecklistCtas(context);

        try {
            const client = getSupabaseClient();
            if (!client) throw new Error("Supabase is not available.");
            const { data, error } = await client.rpc(
                "get_neighborhood_completed_checklist_counts"
            );
            if (error) throw error;

            panels.forEach(panel => render(panel, data, context));
        } catch (error) {
            console.error("Could not load neighborhood completion totals:", error.message || error);
            panels.forEach(panel => {
                const total = panel.querySelector("[data-neighborhood-total]");
                const status = panel.querySelector("[data-neighborhood-status]");
                const list = panel.querySelector("[data-neighborhood-list]");
                const chart = panel.querySelector("[data-neighborhood-chart]");
                const chartSwitch = panel.querySelector("[data-neighborhood-chart-switch]");
                const pie = panel.querySelector("[data-neighborhood-pie]");
                const personal = panel.querySelector("[data-neighborhood-personal]");

                setCompletedTotal(total, null);
                setCompletedCaption(panel.querySelector("[data-neighborhood-caption]"), null);
                setChartSummary(panel.querySelector("[data-neighborhood-summary]"), []);
                if (status) {
                    status.hidden = false;
                    status.textContent = "We couldn't load neighborhood progress. Check your connection and refresh to try again.";
                }
                if (list) list.replaceChildren();
                if (chart) chart.hidden = true;
                if (chartSwitch) chartSwitch.hidden = true;
                if (pie) pie.hidden = true;
                if (personal) {
                    personal.hidden = true;
                    personal.textContent = "";
                }
            });
        }
    }

    window.neighborhoodProgress = { refresh };
    window.addEventListener("profile-neighborhood-updated", refresh);
    const client = getSupabaseClient();
    if (client) {
        client.auth.onAuthStateChange(() => window.setTimeout(refresh, 0));
    }
    refresh();
})();