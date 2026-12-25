(function () {
    "use strict";

    var reduceMotionQuery = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    function motionAllowed() {
        return !reduceMotionQuery || !reduceMotionQuery.matches;
    }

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
    if (mapTabs.length && "MutationObserver" in window) {
        var mapTabObserver = new MutationObserver(function (records) {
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

    var motionTargets = document.querySelectorAll(
        "[data-motion-list], [data-motion-photo], .home-page .neighborhood-count-panel, " +
        ".home-page .home-project-feature, .checklist-page .progress-panel, " +
        ".checklist-page .checklist-address-panel"
    );

    document.querySelectorAll(".home-page [data-motion-list]").forEach(function (list) {
        Array.prototype.forEach.call(list.children, function (item, index) {
            item.style.setProperty("--motion-delay", Math.min(index * 65, 260) + "ms");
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
                    ".home-page .neighborhood-count-panel, .home-page .home-project-feature, " +
                    ".checklist-page .progress-panel, .checklist-page .checklist-address-panel"
                )) {
                    target.classList.add("motion-rise-pending");
                }
                entranceObserver.observe(target);
            }
        });
    }

    var loopElements = Array.prototype.slice.call(document.querySelectorAll(
        ".scroll-arrow, .scroll-cue span, .natural-fire *"
    )).filter(function (element) {
        return window.getComputedStyle(element).animationIterationCount === "infinite";
    });

    if (loopElements.length) {
        var loopObserver = "IntersectionObserver" in window
            ? new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    entry.target.classList.toggle("motion-paused", !entry.isIntersecting || document.hidden);
                });
            }, { rootMargin: "40px" })
            : null;

        loopElements.forEach(function (element) {
            element.classList.add("motion-loop");
            if (loopObserver) {
                loopObserver.observe(element);
            } else if (document.hidden) {
                element.classList.add("motion-paused");
            }
        });

        document.addEventListener("visibilitychange", function () {
            loopElements.forEach(function (element) {
                if (document.hidden) {
                    element.classList.add("motion-paused");
                } else {
                    var rect = element.getBoundingClientRect();
                    var visible = rect.bottom >= 0 && rect.top <= window.innerHeight &&
                        rect.right >= 0 && rect.left <= window.innerWidth;
                    element.classList.toggle("motion-paused", !visible);
                }
            });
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
                    duration: 520,
                    easing: "cubic-bezier(0.2, 0.8, 0.2, 1.08)",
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

        starBorderButton.addEventListener("pointerenter", playStarBorder, { passive: true });
        starBorderButton.addEventListener("pointerdown", playStarBorder, { passive: true });
        starBorderButton.addEventListener("focus", playStarBorder);
        starBorderButton.addEventListener("animationend", function (event) {
            if (event.target === starBorderButton) {
                starBorderButton.classList.remove("is-star-playing");
            }
        });
    }

    document.addEventListener("pointerdown", function (event) {
        if (!motionAllowed() || !event.target.closest) {
            return;
        }

        var target = event.target.closest(
            "button:not(:disabled), a[href], summary, input[type='checkbox']"
        );
        if (!target) {
            return;
        }
        if (target.closest("#congrats-popup")) {
            return;
        }
        if (target.closest(".information-page .action-item")) {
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
        if (event.target.classList.contains("motion-tap")) {
            event.target.classList.remove("motion-tap");
        }
    });
})();
