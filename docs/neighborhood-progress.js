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

    let neighborhoodListPromise = null;

    /* The total number of neighborhoods comes from the same list the site uses
       for response zones, so it is never hardcoded here. */
    function loadNeighborhoodList() {
        if (neighborhoodListPromise) return neighborhoodListPromise;
        neighborhoodListPromise = fetch(new URL("response_zone_neighborhoods.json", document.baseURI))
            .then(response => {
                if (!response.ok) {
                    throw new Error(`Neighborhood list unavailable (${response.status}).`);
                }
                return response.json();
            })
            .then(data => {
                if (!data || typeof data !== "object" || Array.isArray(data)) {
                    throw new Error("Neighborhood list is malformed.");
                }
                const names = new Set();
                Object.keys(data).forEach(name => {
                    const key = cleanNeighborhood(name).toLocaleLowerCase();
                    if (key) names.add(key);
                });
                if (!names.size) throw new Error("Neighborhood list is empty.");
                return names;
            })
            .catch(error => {
                console.warn("Could not load the neighborhood list:", error.message || error);
                neighborhoodListPromise = null;
                return null;
            });
        return neighborhoodListPromise;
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

    const PARTICIPATION_COMPLETE_MESSAGE =
        "Every neighborhood is participating. Thank you for helping District 10 prepare.";

    const reducedMotionQuery = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const participationStates = new WeakMap();
    const chartBarStates = new WeakMap();
    const chartRevealState = new WeakMap();
    const INTRO_DURATION = 900;
    const UPDATE_DURATION = 200;
    const INTRO_EASING = "cubic-bezier(0.2, 0.65, 0.3, 1)";
    const UPDATE_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";

    function createBezierEase(x1, y1, x2, y2) {
        const cx = 3 * x1;
        const bx = 3 * (x2 - x1) - cx;
        const ax = 1 - cx - bx;
        const cy = 3 * y1;
        const by = 3 * (y2 - y1) - cy;
        const ay = 1 - cy - by;
        const sampleX = t => ((ax * t + bx) * t + cx) * t;
        const sampleY = t => ((ay * t + by) * t + cy) * t;
        const sampleDX = t => (3 * ax * t + 2 * bx) * t + cx;
        return x => {
            if (x <= 0) return 0;
            if (x >= 1) return 1;
            let t = x;
            for (let i = 0; i < 8; i += 1) {
                const dx = sampleX(t) - x;
                if (Math.abs(dx) < 1e-6) break;
                const d = sampleDX(t);
                if (Math.abs(d) < 1e-6) break;
                t -= dx / d;
            }
            t = Math.max(0, Math.min(1, t));
            if (Math.abs(sampleX(t) - x) > 1e-5) {
                let low = 0;
                let high = 1;
                for (let i = 0; i < 20; i += 1) {
                    const mid = (low + high) / 2;
                    if (sampleX(mid) < x) low = mid; else high = mid;
                }
                t = (low + high) / 2;
            }
            return sampleY(t);
        };
    }

    const introEase = createBezierEase(0.2, 0.65, 0.3, 1);
    const updateEase = createBezierEase(0.4, 0, 0.2, 1);

    function motionAllowed() {
        return !reducedMotionQuery || !reducedMotionQuery.matches;
    }

    function stopBarMotion(state) {
        if (state.frame) {
            window.cancelAnimationFrame(state.frame);
            state.frame = 0;
        }
        if (state.animation) {
            state.animation.cancel();
            state.animation = null;
        }
    }

    function finishBarMotion(state, targetFraction, targetCount) {
        stopBarMotion(state);
        state.fraction = targetFraction;
        state.count = targetCount;
        state.bar.style.transform = `scaleX(${targetFraction})`;
        if (state.countElement) state.countElement.textContent = String(targetCount);
    }

    function animateBarState(state, targetFraction, targetCount, duration, easing, ease) {
        stopBarMotion(state);
        const fromFraction = state.fraction;
        const fromCount = state.count;
        if (
            !motionAllowed() ||
            typeof state.bar.animate !== "function" ||
            typeof window.requestAnimationFrame !== "function" ||
            (fromFraction === targetFraction && fromCount === targetCount)
        ) {
            finishBarMotion(state, targetFraction, targetCount);
            return;
        }
        const animation = state.bar.animate(
            [
                { transform: `scaleX(${fromFraction})` },
                { transform: `scaleX(${targetFraction})` }
            ],
            { duration, easing, fill: "both" }
        );
        state.animation = animation;
        function finish() {
            finishBarMotion(state, targetFraction, targetCount);
        }
        function step() {
            if (!motionAllowed()) {
                finish();
                return;
            }
            const current = typeof animation.currentTime === "number" ? animation.currentTime : 0;
            const progress = Math.min(Math.max(current / duration, 0), 1);
            const eased = ease(progress);
            state.fraction = fromFraction + (targetFraction - fromFraction) * eased;
            state.count = Math.round(fromCount + (targetCount - fromCount) * eased);
            if (state.countElement) state.countElement.textContent = String(state.count);
            if (progress < 1) {
                state.frame = window.requestAnimationFrame(step);
            } else {
                finish();
            }
        }
        state.frame = window.requestAnimationFrame(step);
    }

    function observeParticipation(state) {
        if (state.observer) return;
        if (!("IntersectionObserver" in window)) {
            state.introduced = true;
            animateBarState(
                state,
                state.targetFraction,
                state.targetCount,
                INTRO_DURATION,
                INTRO_EASING,
                introEase
            );
            return;
        }
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            state.observer = null;
            state.introduced = true;
            animateBarState(
                state,
                state.targetFraction,
                state.targetCount,
                INTRO_DURATION,
                INTRO_EASING,
                introEase
            );
        }, { threshold: 0.15 });
        state.observer = observer;
        observer.observe(state.box);
    }

    function revealChartBars(list) {
        if (!list) return;
        list.querySelectorAll(".neighborhood-chart-bar").forEach(bar => {
            const state = chartBarStates.get(bar);
            if (!state) return;
            animateBarState(
                state,
                state.targetFraction,
                state.targetCount,
                INTRO_DURATION,
                INTRO_EASING,
                introEase
            );
        });
    }

    function observeChartList(list, reveal) {
        if (reveal.observer) {
            reveal.observer.disconnect();
            reveal.observer = null;
        }
        if (!("IntersectionObserver" in window)) {
            reveal.introduced = true;
            revealChartBars(list);
            return;
        }
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            reveal.observer = null;
            reveal.introduced = true;
            revealChartBars(list);
        }, { threshold: 0.1 });
        reveal.observer = observer;
        observer.observe(list);
    }

    function setParticipation(panel, participating, neighborhoodList) {
        const box = panel.querySelector("[data-neighborhood-participation]");
        const message = panel.querySelector("[data-participation-message]");
        if (!box) return;
        const fill = box.querySelector(".neighborhood-participation-fill");
        const count = box.querySelector("[data-participation-count]");
        const totalElement = box.querySelector("[data-participation-total]");
        let state = participationStates.get(box);
        if (!state) {
            state = {
                box,
                bar: fill,
                countElement: count,
                fraction: 0,
                count: 0,
                targetFraction: 0,
                targetCount: 0,
                introduced: false,
                observer: null,
                animation: null,
                frame: 0
            };
            participationStates.set(box, state);
        }

        const total = neighborhoodList ? neighborhoodList.size : 0;
        if (!total) {
            box.hidden = true;
            box.classList.remove("is-complete");
            box.style.removeProperty("--participation-progress");
            if (state.observer) {
                state.observer.disconnect();
                state.observer = null;
            }
            stopBarMotion(state);
            state.fraction = 0;
            state.count = 0;
            state.targetFraction = 0;
            state.targetCount = 0;
            if (state.bar) state.bar.style.transform = "scaleX(0)";
            if (state.countElement) state.countElement.textContent = "0";
            if (message) {
                message.textContent = "";
                message.hidden = true;
            }
            return;
        }
        if (!fill || !count) return;

        const shown = Math.min(Math.max(0, participating), total);
        box.hidden = false;
        if (totalElement) totalElement.textContent = String(total);

        const allParticipating = shown >= total;
        box.classList.toggle("is-complete", allParticipating);
        if (message) {
            message.textContent = allParticipating ? PARTICIPATION_COMPLETE_MESSAGE : "";
            message.hidden = !allParticipating;
        }

        state.targetFraction = shown / total;
        state.targetCount = shown;
        if (!state.introduced) {
            if (!motionAllowed()) {
                if (state.observer) {
                    state.observer.disconnect();
                    state.observer = null;
                }
                state.introduced = true;
                finishBarMotion(state, state.targetFraction, state.targetCount);
                return;
            }
            state.countElement.textContent = "0";
            state.bar.style.transform = "scaleX(0)";
            observeParticipation(state);
            return;
        }
        animateBarState(
            state,
            state.targetFraction,
            state.targetCount,
            UPDATE_DURATION,
            UPDATE_EASING,
            updateEase
        );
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

    function updateChartSwitchIndicator(panel) {
        const chartSwitch = panel.querySelector("[data-neighborhood-chart-switch]");
        if (!chartSwitch) return;
        const active = chartSwitch.querySelector('[data-chart-mode][aria-pressed="true"]');
        if (!active) return;
        const switchRect = chartSwitch.getBoundingClientRect();
        const buttonRect = active.getBoundingClientRect();
        if (!switchRect.width || !buttonRect.width) return;
        chartSwitch.style.setProperty(
            "--chart-switch-x",
            `${buttonRect.left - switchRect.left - chartSwitch.clientLeft}px`
        );
        chartSwitch.style.setProperty("--chart-switch-width", `${buttonRect.width}px`);
        if (!chartSwitch.hasAttribute("data-indicator-ready")) {
            window.requestAnimationFrame(() => {
                chartSwitch.setAttribute("data-indicator-ready", "");
            });
        }
    }

    function fadeChartView(element) {
        if (!element || typeof element.animate !== "function" || !motionAllowed()) return;
        element.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 160, easing: "ease-out" }
        );
    }

    function setChartMode(panel, mode) {
        const pieButton = panel.querySelector('[data-chart-mode="pie"]');
        if (mode === "pie" && pieButton?.disabled) return;

        const previousMode = panel.dataset.neighborhoodChartMode;
        panel.dataset.neighborhoodChartMode = mode;
        const list = panel.querySelector("[data-neighborhood-list]");
        const pie = panel.querySelector("[data-neighborhood-pie]");
        if (list) list.hidden = mode === "pie";
        if (pie) pie.hidden = mode !== "pie";

        panel.querySelectorAll("[data-chart-mode]").forEach(button => {
            button.setAttribute("aria-pressed", String(button.dataset.chartMode === mode));
        });
        updateChartSwitchIndicator(panel);
        if (previousMode && previousMode !== mode) {
            fadeChartView(mode === "pie" ? pie : list);
        }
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

        const anchor = panel.querySelector("[data-neighborhood-participation]") || chart;
        anchor.before(chartSwitch);

        if ("ResizeObserver" in window) {
            const chartSwitchResizeObserver = new ResizeObserver(() =>
                updateChartSwitchIndicator(panel)
            );
            chartSwitchResizeObserver.observe(chartSwitch);
            chartSwitch.querySelectorAll("[data-chart-mode]").forEach(button => {
                chartSwitchResizeObserver.observe(button);
            });
        } else {
            window.addEventListener(
                "resize",
                () => updateChartSwitchIndicator(panel),
                { passive: true }
            );
        }
        return chartSwitch;
    }

    function togglePulledSlice(panel, label) {
        const key = String(label || "").toLocaleLowerCase();
        const shapes = panel._neighborhoodPieSlices;
        if (!shapes || !key) return;
        const target = shapes.get(key);
        if (!target) return;
        const wasPulled = target.classList.contains("is-pulled");
        shapes.forEach(shape => {
    shape.classList.remove("is-pulled");
    shape._percentageLabel?.classList.remove("is-pulled");
});

if (!wasPulled) {
    target.classList.add("is-pulled");
    target._percentageLabel?.classList.add("is-pulled");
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

        const sliceShapes = new Map();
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

            const pull = fraction >= 0.9999 ? 0 : 10;
            shape.style.setProperty("--slice-pull-x", `${(Math.cos(middleAngle) * pull).toFixed(2)}px`);
            shape.style.setProperty("--slice-pull-y", `${(Math.sin(middleAngle) * pull).toFixed(2)}px`);
            sliceShapes.set(slice.label.toLocaleLowerCase(), shape);
            shape.style.animationDelay = `${Math.min(index * 15, 75)}ms`;
            shape.setAttribute("fill", colors.fill);
            shape.setAttribute(
                "class",
                "neighborhood-pie-slice" +
            (slice.isCurrent ? " is-current-neighborhood is-pulled" : "")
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
                label.style.setProperty(
              "--slice-pull-x",
             `${(Math.cos(middleAngle) * pull).toFixed(2)}px`
            );

            label.style.setProperty(
             "--slice-pull-y",
            `${(Math.sin(middleAngle) * pull).toFixed(2)}px`
            );
                label.setAttribute("fill", colors.text);
                label.setAttribute("text-anchor", "middle");
                label.setAttribute("dominant-baseline", "central");
                label.setAttribute("aria-hidden", "true");
                label.textContent = percentageText;
                svg.appendChild(label);
                shape._percentageLabel = label;

            if (slice.isCurrent) {
            label.classList.add("is-pulled");
             }
            }
        });

        panel._neighborhoodPieSlices = sliceShapes;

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
            item.addEventListener("click", () => togglePulledSlice(panel, slice.label));
            legend.appendChild(item);
        });

        pie.append(svg, tooltip, legend, alternative);
        pie.hidden = false;
    }

    function render(panel, rows, context, neighborhoodList) {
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
        const previousChartValues = panel._chartSnapshot || null;
        const chartReveal = chartRevealState.get(panel) || { introduced: false, observer: null };
        chartRevealState.set(panel, chartReveal);
        if (chartReveal.observer) {
            chartReveal.observer.disconnect();
            chartReveal.observer = null;
        }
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
        const participating = neighborhoodList
            ? Array.from(merged.keys()).filter(key => neighborhoodList.has(key)).length
            : 0;
        setParticipation(panel, participating, neighborhoodList);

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
            const fraction = highest > 0 ? entry.completed / highest : 0;
            let startFraction = 0;
            let startCount = 0;
            if (chartReveal.introduced && previousChartValues) {
                const previous = previousChartValues.get(entry.neighborhood.toLocaleLowerCase());
                if (previous) {
                    startFraction = previous.fraction;
                    startCount = previous.completed;
                }
            }
            count.textContent = String(startCount);
            count.style.fontWeight = String(weight);

            head.append(rankNumber, name, count);

            const track = document.createElement("div");
            track.className = "neighborhood-chart-track";
            track.setAttribute("aria-hidden", "true");

            const bar = document.createElement("span");
            bar.className = "neighborhood-chart-bar";
            bar.style.transform = `scaleX(${startFraction})`;
            chartBarStates.set(bar, {
                bar,
                countElement: count,
                fraction: startFraction,
                count: startCount,
                targetFraction: fraction,
                targetCount: entry.completed,
                animation: null,
                frame: 0
            });
            track.appendChild(bar);

            item.append(head, track);
            item.addEventListener("click", () => togglePulledSlice(panel, entry.neighborhood));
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
        panel._chartSnapshot = new Map(
            entries.map(entry => [
                entry.neighborhood.toLocaleLowerCase(),
                {
                    completed: entry.completed,
                    fraction: highest > 0 ? entry.completed / highest : 0
                }
            ])
        );
        if (chartReveal.introduced) {
            list.querySelectorAll(".neighborhood-chart-bar").forEach(bar => {
                const state = chartBarStates.get(bar);
                if (!state) return;
                animateBarState(
                    state,
                    state.targetFraction,
                    state.targetCount,
                    UPDATE_DURATION,
                    UPDATE_EASING,
                    updateEase
                );
            });
        } else if (!motionAllowed()) {
            chartReveal.introduced = true;
            revealChartBars(list);
        } else {
            observeChartList(list, chartReveal);
        }
        if (status) {
            status.textContent = "";
            status.hidden = true;
        }
    }

    /* Build the chart only when its panel gets near the screen, so the
       first page view on a phone does not pay for off-screen work. */
    const renderedWhenVisible = new WeakSet();

    function whenPanelNearViewport(panel, callback) {
        if (renderedWhenVisible.has(panel) || !("IntersectionObserver" in window)) {
            callback();
            return;
        }
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            renderedWhenVisible.add(panel);
            observer.disconnect();
            callback();
        }, { rootMargin: "200px 0px" });
        observer.observe(panel);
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
            const [neighborhoodList, result] = await Promise.all([
                loadNeighborhoodList(),
                client.rpc("get_neighborhood_completed_checklist_counts")
            ]);
            const { data, error } = result;
            if (error) throw error;

            panels.forEach(panel =>
                whenPanelNearViewport(panel, () =>
                    render(panel, data, context, neighborhoodList)
                )
            );
        } catch (error) {
            console.error("Could not load neighborhood completion totals:", error.message || error);
            panels.forEach(panel => {
                const total = panel.querySelector("[data-neighborhood-total]");
                const status = panel.querySelector("[data-neighborhood-status]");
                const list = panel.querySelector("[data-neighborhood-list]");
                const chart = panel.querySelector("[data-neighborhood-chart]");
                const chartSwitch = panel.querySelector("[data-neighborhood-chart-switch]");
                const pie = panel.querySelector("[data-neighborhood-pie]");

                setCompletedTotal(total, null);
                setCompletedCaption(panel.querySelector("[data-neighborhood-caption]"), null);
                setChartSummary(panel.querySelector("[data-neighborhood-summary]"), []);
                setParticipation(panel, 0, null);
                if (status) {
                    status.hidden = false;
                    status.textContent = "We couldn't load neighborhood progress. Check your connection and refresh to try again.";
                }
                if (list) list.replaceChildren();
                if (chart) chart.hidden = true;
                if (chartSwitch) chartSwitch.hidden = true;
                if (pie) pie.hidden = true;
            });
        }
    }

    window.neighborhoodProgress = { refresh };
    const client = getSupabaseClient();
    if (client) {
        client.auth.onAuthStateChange(() => window.setTimeout(refresh, 0));
    }
    refresh();
})();