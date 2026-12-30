(function () {
    "use strict";

    var reduceMotionQuery = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    function motionAllowed() {
        return !reduceMotionQuery || !reduceMotionQuery.matches;
    }

    var backToTopButton = document.createElement("button");
    backToTopButton.type = "button";
    backToTopButton.className = "back-to-top";
    backToTopButton.setAttribute("aria-label", "Back to top");
    backToTopButton.textContent = "↑ Top";
    backToTopButton.hidden = true;
    document.body.appendChild(backToTopButton);

    var backToTopVisible = false;
    var backToTopFrame = 0;

    function syncBackToTopButton() {
        backToTopFrame = 0;
        var visible = window.scrollY > 560 || document.activeElement === backToTopButton;
        if (visible === backToTopVisible) {
            return;
        }
        backToTopVisible = visible;
        backToTopButton.hidden = !visible;
        backToTopButton.classList.toggle("is-visible", visible);
    }

    function queueBackToTopSync() {
        if (!backToTopFrame) {
            backToTopFrame = window.requestAnimationFrame(syncBackToTopButton);
        }
    }

    backToTopButton.addEventListener("click", function () {
        window.scrollTo({
            top: 0,
            behavior: motionAllowed() ? "smooth" : "auto"
        });
    });
    backToTopButton.addEventListener("focusout", queueBackToTopSync);
    window.addEventListener("scroll", queueBackToTopSync, { passive: true });
    window.addEventListener("resize", queueBackToTopSync, { passive: true });

    var networkStatus = document.createElement("p");
    var onlineNoticeTimer = 0;
    networkStatus.className = "network-status";
    networkStatus.setAttribute("role", "status");
    networkStatus.setAttribute("aria-live", "polite");
    networkStatus.hidden = true;
    document.body.appendChild(networkStatus);

    function showOfflineNotice() {
        window.clearTimeout(onlineNoticeTimer);
        networkStatus.textContent =
            "You're offline. Account updates won't sync until you reconnect.";
        networkStatus.hidden = false;
    }

    function showOnlineNotice() {
        networkStatus.textContent =
            "Your device is back online. Retry if an update still fails.";
        networkStatus.hidden = false;
        window.clearTimeout(onlineNoticeTimer);
        onlineNoticeTimer = window.setTimeout(function () {
            networkStatus.hidden = true;
        }, 5000);
    }

    if (navigator.onLine === false) {
        showOfflineNotice();
    }
    window.addEventListener("offline", showOfflineNotice);
    window.addEventListener("online", showOnlineNotice);

    var tabList = document.querySelector(".checklist-tab-list");

    function animatePanel(panel) {
        if (!panel || panel.hidden || !motionAllowed()) {
            return;
        }

        panel.classList.remove("motion-panel-enter");
        window.requestAnimationFrame(function () {
            panel.classList.add("motion-panel-enter");
        });
    }

    function animateSelectedPanel(tabs) {
        var selectedTab = Array.from(tabs).find(function (tab) {
            return tab.getAttribute("aria-selected") === "true";
        });

        if (selectedTab) {
            animatePanel(document.getElementById(selectedTab.getAttribute("aria-controls")));
        }
    }

    if (tabList) {
        var tabs = tabList.querySelectorAll(".checklist-tab");

        function updateTabIndicator() {
            var selectedTab = tabList.querySelector('.checklist-tab[aria-selected="true"]');

            if (!selectedTab) {
                return;
            }

            var listRect = tabList.getBoundingClientRect();
            var tabRect = selectedTab.getBoundingClientRect();

            tabList.style.setProperty("--tab-indicator-x", (tabRect.left - listRect.left) + "px");
            tabList.style.setProperty("--tab-indicator-y", (tabRect.bottom - listRect.top - 2) + "px");
            tabList.style.setProperty(
                "--tab-indicator-scale",
                listRect.width ? String(tabRect.width / listRect.width) : "0"
            );
            tabList.setAttribute("data-indicator-ready", "");
        }

        updateTabIndicator();

        if ("MutationObserver" in window) {
            var selectionObserver = new MutationObserver(function (records) {
                updateTabIndicator();
            });
            selectionObserver.observe(tabList, {
                subtree: true,
                attributes: true,
                attributeFilter: ["aria-selected"]
            });
        }

        if ("ResizeObserver" in window) {
            var sizeObserver = new ResizeObserver(updateTabIndicator);
            sizeObserver.observe(tabList);
            tabs.forEach(function (tab) {
                sizeObserver.observe(tab);
            });
        } else {
            window.addEventListener("resize", updateTabIndicator, { passive: true });
        }
    }

    var mapTabs = document.querySelectorAll("[data-map-top-tab]");
    var mapTabList = document.querySelector(".map-top-tabs");

    function updateMapTabIndicator() {
        if (!mapTabList) {
            return;
        }

        var selectedTab = mapTabList.querySelector('[data-map-top-tab][aria-selected="true"]');
        if (!selectedTab) {
            return;
        }

        var listRect = mapTabList.getBoundingClientRect();
        var tabRect = selectedTab.getBoundingClientRect();
        var innerWidth = Math.max(0, listRect.width - 6);

        mapTabList.style.setProperty(
            "--map-tab-indicator-x",
            Math.max(0, tabRect.left - listRect.left - 3) + "px"
        );
        mapTabList.style.setProperty(
            "--map-tab-indicator-scale",
            innerWidth ? String(tabRect.width / innerWidth) : "0"
        );
        mapTabList.setAttribute("data-indicator-ready", "");
    }

    if (mapTabs.length && mapTabList) {
        updateMapTabIndicator();
        mapTabs.forEach(function (tab) {
            tab.addEventListener("click", updateMapTabIndicator);
            tab.addEventListener("keydown", updateMapTabIndicator);
        });

        if ("ResizeObserver" in window) {
            var mapTabSizeObserver = new ResizeObserver(updateMapTabIndicator);
            mapTabSizeObserver.observe(mapTabList);
            mapTabs.forEach(function (tab) {
                mapTabSizeObserver.observe(tab);
            });
        } else {
            window.addEventListener("resize", updateMapTabIndicator, { passive: true });
        }
    }

    if (mapTabs.length && "MutationObserver" in window) {
        var mapTabObserver = new MutationObserver(function (records) {
            updateMapTabIndicator();
            if (records.some(function (record) {
                return record.target.getAttribute("aria-selected") === "true";
            })) {
                animateSelectedPanel(mapTabs);
            }
        });
        mapTabs.forEach(function (tab) {
            mapTabObserver.observe(tab, {
                attributes: true,
                attributeFilter: ["aria-selected"]
            });
        });
    }

    // Sections that lift slightly when they scroll into view.
    var motionTargets = document.querySelectorAll(
        "[data-motion-list], [data-motion-photo], .home-page .neighborhood-count-panel, " +
        ".checklist-page .neighborhood-count-panel, .home-page .home-project-feature, " +
        ".checklist-page .progress-panel, .checklist-page .checklist-address-panel, " +
        ".checklist-page .checklist-section, .checklist-page .readiness-next, " +
        ".information-page .action-item, .information-page .resource-panel"
    );

    document.querySelectorAll(".home-page [data-motion-list]").forEach(function (list) {
        Array.prototype.forEach.call(list.children, function (item, index) {
            item.style.setProperty("--motion-delay", Math.min(index * 40, 140) + "ms");
        });
    });

    if (motionAllowed() && "IntersectionObserver" in window && motionTargets.length) {
        var entranceObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.remove("motion-pending");
                    entry.target.classList.add("motion-visible");
                    entry.target.classList.remove("motion-rise-pending");
                    entry.target.classList.add("motion-rise-visible");
                    entranceObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });

        motionTargets.forEach(function (target) {
            if (target.getBoundingClientRect().top <= window.innerHeight) {
                target.classList.add("motion-visible");
                target.classList.add("motion-rise-visible");
            } else {
                if (target.matches("[data-motion-list], [data-motion-photo]")) {
                    target.classList.add("motion-pending");
                }
                if (target.matches(
                    ".home-page .neighborhood-count-panel, .checklist-page .neighborhood-count-panel, " +
                    ".home-page .home-project-feature, .checklist-page .progress-panel, " +
                    ".checklist-page .checklist-address-panel, .checklist-page .checklist-section, " +
                    ".checklist-page .readiness-next, .information-page .action-item, " +
                    ".information-page .resource-panel"
                )) {
                    target.classList.add("motion-rise-pending");
                }
                entranceObserver.observe(target);
            }
        });
    }

    var evacuationDetails = document.querySelectorAll(".information-page .action-item");
    var evacuationAnimations = new Map();

    function clearEvacuationAnimation(details) {
        var state = evacuationAnimations.get(details);
        var body = details.querySelector(".action-body");

        if (!body) {
            return;
        }
        if (state) {
            state.animation.cancel();
            evacuationAnimations.delete(details);
        }
        body.style.removeProperty("height");
        body.style.removeProperty("overflow");
    }

    evacuationDetails.forEach(function (details) {
        details.querySelector("summary").addEventListener("click", function (event) {
            var body = details.querySelector(".action-body");
            if (!body || !motionAllowed() || typeof body.animate !== "function") {
                return;
            }

            event.preventDefault();

            var previousState = evacuationAnimations.get(details);
            var shouldOpen = previousState ? previousState.closing : !details.open;
            var currentHeight = previousState
                ? body.getBoundingClientRect().height
                : (details.open ? body.getBoundingClientRect().height : 0);
            var currentPaddingBottom = previousState
                ? window.getComputedStyle(body).paddingBottom
                : (details.open ? window.getComputedStyle(body).paddingBottom : "0px");

            clearEvacuationAnimation(details);
            if (shouldOpen) {
                details.open = true;
            }

            var targetPaddingBottom = shouldOpen
                ? window.getComputedStyle(body).paddingBottom
                : "0px";
            var targetHeight = shouldOpen ? body.scrollHeight : 0;
            body.style.overflow = "hidden";
            var animation = body.animate(
                [
                    { height: currentHeight + "px", paddingBottom: currentPaddingBottom },
                    { height: targetHeight + "px", paddingBottom: targetPaddingBottom }
                ],
                {
                    duration: 200,
                    easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
                    fill: "both"
                }
            );
            var state = { animation: animation, closing: !shouldOpen };
            evacuationAnimations.set(details, state);
            animation.addEventListener("finish", function () {
                if (evacuationAnimations.get(details) !== state) {
                    return;
                }
                evacuationAnimations.delete(details);
                animation.cancel();
                body.style.removeProperty("height");
                body.style.removeProperty("overflow");
                if (state.closing) {
                    details.open = false;
                }
            });
        });
    });

    if (reduceMotionQuery) {
        var clearMotionClasses = function () {
            if (!reduceMotionQuery.matches) {
                return;
            }
            evacuationDetails.forEach(clearEvacuationAnimation);
            motionTargets.forEach(function (target) {
                target.classList.remove("motion-pending", "motion-rise-pending", "motion-rise-visible");
            });
            document.querySelectorAll(".motion-tap").forEach(function (target) {
                target.classList.remove("motion-tap");
            });
            document.querySelectorAll(".motion-check-draw").forEach(function (target) {
                target.classList.remove("motion-check-draw");
            });
            document.querySelectorAll(".motion-progress-milestone").forEach(function (target) {
                target.classList.remove("motion-progress-milestone");
            });
            document.querySelectorAll("[data-star-border].is-star-playing").forEach(function (target) {
                target.classList.remove("is-star-playing");
            });
        };
        if (reduceMotionQuery.addEventListener) {
            reduceMotionQuery.addEventListener("change", clearMotionClasses);
        } else if (reduceMotionQuery.addListener) {
            reduceMotionQuery.addListener(clearMotionClasses);
        }
    }

    var starBorderButton = document.querySelector("[data-star-border]");

    if (starBorderButton) {
        var starAnimationFrame = 0;

        function playStarBorder() {
            if (!motionAllowed()) {
                return;
            }

            window.cancelAnimationFrame(starAnimationFrame);
            starBorderButton.classList.remove("is-star-playing");
            starAnimationFrame = window.requestAnimationFrame(function () {
                starBorderButton.classList.add("is-star-playing");
            });
        }

        if (window.matchMedia && window.matchMedia("(hover: hover)").matches) {
            starBorderButton.addEventListener("pointerenter", playStarBorder, { passive: true });
        }
        // A tap focuses a link on phones. Play the border sweep only for
        // keyboard focus so a tap does not start a repaint-heavy animation.
        starBorderButton.addEventListener("focus", function () {
            if (starBorderButton.matches(":focus-visible")) {
                playStarBorder();
            }
        });
        starBorderButton.addEventListener("animationend", function (event) {
            if (event.target === starBorderButton) {
                starBorderButton.classList.remove("is-star-playing");
            }
        });
    }

    document.addEventListener("change", function (event) {
        var checkbox = event.target;
        if (
            !checkbox.matches ||
            !checkbox.matches(".checklist-page .checklist-item input[type='checkbox']") ||
            !checkbox.checked ||
            !motionAllowed()
        ) {
            return;
        }

        var label = checkbox.labels && checkbox.labels[0];
        if (!label) {
            return;
        }

        label.classList.remove("motion-check-draw");
        window.requestAnimationFrame(function () {
            label.classList.add("motion-check-draw");
        });
    });

    document.addEventListener("pointerdown", function (event) {
        if (!motionAllowed() || !event.target.closest) {
            return;
        }

        var target = event.target.closest(
            "button:not(:disabled), a[href], summary, input[type='checkbox']"
        );
        if (!target && !event.target.closest("input:not([type='checkbox']), textarea, select")) {
            target = event.target.closest(
                ".home-page .home-action-list > li, .home-page .neighborhood-count-panel, " +
                ".home-page .home-project-feature, .checklist-page .checklist-item, " +
                ".checklist-page .progress-panel, .checklist-page .checklist-address-panel, " +
                ".checklist-page .neighborhood-count-panel, .information-page .resource-panel, " +
                ".neighborhood-chart-row"
            );
        }
        if (!target) {
            return;
        }
        if (target.closest("#congrats-popup")) {
            return;
        }
        if (target.matches("summary")) {
            target = target.querySelector(".action-toggle") || target;
        }

        target.classList.remove("motion-tap");
        window.requestAnimationFrame(function () {
            target.classList.add("motion-tap");
        });
    }, { passive: true });

    document.addEventListener("animationend", function (event) {
        if (event.target.classList.contains("motion-panel-enter")) {
            event.target.classList.remove("motion-panel-enter");
        }
        if (
            event.animationName === "motion-tap-press" &&
            event.target.classList.contains("motion-tap")
        ) {
            event.target.classList.remove("motion-tap");
        }
        if (
            event.animationName === "motion-checkmark-draw" &&
            event.target.classList.contains("motion-check-draw")
        ) {
            event.target.classList.remove("motion-check-draw");
        }
    });
})();
