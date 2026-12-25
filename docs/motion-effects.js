(function () {
    "use strict";

    var reduceMotion = window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var tabList = document.querySelector(".checklist-tab-list");

    if (tabList) {
        var tabs = tabList.querySelectorAll(".checklist-tab");

        function updateTabIndicator() {
            var selectedTab = tabList.querySelector('.checklist-tab[aria-selected="true"]');

            if (!selectedTab) {
                return;
            }

            var listRect = tabList.getBoundingClientRect();
            var tabRect = selectedTab.getBoundingClientRect();

            tabList.style.setProperty("--tab-indicator-left", (tabRect.left - listRect.left) + "px");
            tabList.style.setProperty("--tab-indicator-top", (tabRect.bottom - listRect.top - 2) + "px");
            tabList.style.setProperty("--tab-indicator-width", tabRect.width + "px");
            tabList.setAttribute("data-indicator-ready", "");
        }

        updateTabIndicator();

        if ("MutationObserver" in window) {
            var selectionObserver = new MutationObserver(updateTabIndicator);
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

    var motionTargets = document.querySelectorAll("[data-motion-list], [data-motion-photo]");

    if (!reduceMotion && "IntersectionObserver" in window && motionTargets.length) {
        var entranceObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.remove("motion-pending");
                    entry.target.classList.add("motion-visible");
                    entranceObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });

        motionTargets.forEach(function (target) {
            if (target.getBoundingClientRect().top <= window.innerHeight) {
                target.classList.add("motion-visible");
            } else {
                target.classList.add("motion-pending");
                entranceObserver.observe(target);
            }
        });
    }

    var starBorderButton = document.querySelector("[data-star-border]");

    if (starBorderButton) {
        var starAnimationFrame = 0;

        function playStarBorder() {
            if (window.matchMedia &&
                window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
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
})();
