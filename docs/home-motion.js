(function () {
    "use strict";

    var homePage = document.querySelector(".home-page");
    if (!homePage) {
        return;
    }

    var reduceMotionQuery = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    function motionAllowed() {
        return !reduceMotionQuery || !reduceMotionQuery.matches;
    }

    // Scroll groups: each heading comes before its boxes.
    // Boxes are staggered 150ms apart.
    var groups = [
        {
            heading: ".neighborhood-count-intro",
            boxes: [".neighborhood-count-results"]
        },
        {
            heading: ".home-action-intro",
            boxes: ".home-action-list > li"
        },
        {
            heading: null,
            // The image and copy sit side by side on desktop.
            boxes: [
                { selector: ".home-project-feature > img", side: "left" },
                { selector: ".home-project-copy", side: "right" }
            ]
        }
    ];

    function setBoxSide(element, side) {
        if (!side) {
            return;
        }
        element.classList.add("home-reveal-" + side);
    }

    function addRevealTarget(element, kind, delayMs, side) {
        element.classList.add("home-reveal");
        element.classList.add(kind === "heading" ? "home-reveal-heading" : "home-reveal-box");
        setBoxSide(element, side);
        element.style.setProperty("--home-reveal-delay", delayMs + "ms");
        return element;
    }

    var revealTargets = [];

    groups.forEach(function (group) {
        var heading = group.heading ? homePage.querySelector(group.heading) : null;
        var boxes = [];

        if (heading) {
            boxes.push({ element: heading, kind: "heading", delay: 0 });
        }

        if (typeof group.boxes === "string") {
            Array.prototype.forEach.call(homePage.querySelectorAll(group.boxes), function (element, index) {
                boxes.push({
                    element: element,
                    kind: "box",
                    delay: 150 + index * 150
                });
            });
        } else {
            group.boxes.forEach(function (box, index) {
                var element = homePage.querySelector(box.selector);
                if (element) {
                    boxes.push({
                        element: element,
                        kind: "box",
                        delay: 150 + index * 150,
                        side: box.side
                    });
                }
            });
        }

        boxes.forEach(function (item) {
            revealTargets.push(item);
        });
    });

    function clearPending() {
        revealTargets.forEach(function (item) {
            item.element.classList.remove("is-pending", "is-in");
        });
    }

    if (motionAllowed() && "IntersectionObserver" in window) {
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) {
                    return;
                }
                // Remove the hidden start state; the CSS transition runs once.
                entry.target.classList.remove("is-pending");
                entry.target.classList.add("is-in");
                observer.unobserve(entry.target);
            });
        }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

        revealTargets.forEach(function (item) {
            var element = item.element;
            var rect = element.getBoundingClientRect();

            // Elements already on screen keep their visible state. They do not
            // wait for a scroll event.
            if (rect.top < window.innerHeight && rect.bottom > 0) {
                return;
            }

            addRevealTarget(element, item.kind, item.delay, item.side);
            element.classList.add("is-pending");
            observer.observe(element);
        });

        // If a keyboard user tabs to a pending item, show it at once.
        homePage.addEventListener("focusin", function (event) {
            var target = event.target.closest ? event.target.closest(".home-reveal.is-pending") : null;
            if (!target) {
                return;
            }
            target.classList.remove("is-pending");
            target.classList.add("is-in");
            observer.unobserve(target);
        });

        if (reduceMotionQuery) {
            var onChange = function () {
                if (reduceMotionQuery.matches) {
                    observer.disconnect();
                    clearPending();
                }
            };
            if (reduceMotionQuery.addEventListener) {
                reduceMotionQuery.addEventListener("change", onChange);
            } else if (reduceMotionQuery.addListener) {
                reduceMotionQuery.addListener(onChange);
            }
        }
    }
})();
