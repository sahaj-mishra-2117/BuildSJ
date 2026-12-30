/* =========================================
   BUILD SJ - CHECKLIST FUNCTIONALITY
   ========================================= */

let previousFocus;
let signInPromptPreviousFocus;
let confettiCelebrated = false;

function showChecklistSignInPrompt(returnFocusTo = document.activeElement) {
    const prompt = document.getElementById("checklist-signin-prompt");
    if (!prompt || !prompt.hidden) return;

    signInPromptPreviousFocus = returnFocusTo;
    prompt.hidden = false;
    prompt.querySelector(".btn-primary").focus();
}

function closeChecklistSignInPrompt() {
    const prompt = document.getElementById("checklist-signin-prompt");
    if (!prompt || prompt.hidden) return;

    prompt.hidden = true;
    if (signInPromptPreviousFocus?.isConnected && !signInPromptPreviousFocus.disabled) {
        signInPromptPreviousFocus.focus();
    } else {
        document.getElementById("submit-checklist")?.focus();
    }
    signInPromptPreviousFocus = null;
}

/* =========================================
   JOLLY CELEBRATION SOUND
   ========================================= */

async function playCelebrationSound() {

    const AudioContext = window.AudioContext ||
                         window.webkitAudioContext;

    if (!AudioContext) return;

    const audio = new AudioContext();
    await audio.resume();

    const start = audio.currentTime + 0.03;

    function note(frequency, time, duration, volume, type = "sine") {

        const oscillator = audio.createOscillator();
        const gain = audio.createGain();

        oscillator.type = type;
        oscillator.frequency.value = frequency;

        gain.gain.setValueAtTime(0.0001, start + time);

        gain.gain.exponentialRampToValueAtTime(
            volume, start + time + 0.012
        );

        gain.gain.exponentialRampToValueAtTime(
            0.0001, start + time + duration
        );

        oscillator.connect(gain);
        gain.connect(audio.destination);

        oscillator.start(start + time);
        oscillator.stop(start + time + duration + 0.01);
    }

    // Happy, bouncy melody
    const melody = [
        [659.25, 0],
        [783.99, 0.12],
        [880, 0.24],
        [783.99, 0.36],
        [1046.5, 0.48],
        [880, 0.72],
        [987.77, 0.84],
        [1174.66, 0.96],
        [1318.51, 1.08],
        [1046.5, 1.32],
        [1567.98, 1.56]
    ];

    melody.forEach(([frequency, time]) => {
        note(frequency, time, 0.32, 0.13, "triangle");
        note(frequency * 2, time, 0.2, 0.035);
    });

    // Playful background notes
    const bass = [
        [261.63, 0],
        [392, 0.24],
        [329.63, 0.48],
        [392, 0.72],
        [293.66, 0.96],
        [392, 1.20],
        [261.63, 1.56]
    ];

    bass.forEach(([frequency, time]) => {
        note(frequency, time, 0.23, 0.09);
    });

    // Happy final chord
    [523.25, 659.25, 783.99, 1046.5, 1567.98]
        .forEach(frequency => {
            note(frequency, 1.56, 0.85, 0.045, "triangle");
        });

    // Sparkling bells
    [2093, 2637, 3136, 4186]
        .forEach((frequency, index) => {
            note(frequency, 1.65 + index * 0.10, 0.4, 0.025);
        });

    // Release audio resources
    setTimeout(() => {
        audio.close().catch(() => {});
    }, 3000);
}

/* =========================================
   RED AND GOLD CONFETTI ANIMATION
   ========================================= */

const CONFETTI_SCRIPT_URL = "https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js";
const CONFETTI_SCRIPT_INTEGRITY = "sha384-sPwMflxqfAN+Q5mvlkLmHiX3PORGbZSXHiSGPTXT9VHCD/AB+b+r+vJWsqprv+7k";
let confettiLoaderPromise = null;

/* The confetti library is small but expensive to parse on phones, so it
   loads only when the checklist is nearly done or the celebration starts. */
function loadConfettiLibrary() {
    if (typeof confetti === "function") return Promise.resolve();
    if (confettiLoaderPromise) return confettiLoaderPromise;

    confettiLoaderPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = CONFETTI_SCRIPT_URL;
        script.integrity = CONFETTI_SCRIPT_INTEGRITY;
        script.crossOrigin = "anonymous";
        script.onload = () => resolve();
        script.onerror = () => {
            confettiLoaderPromise = null;
            reject(new Error("Confetti library failed to load."));
        };
        document.head.appendChild(script);
    });
    return confettiLoaderPromise;
}

function launchConfetti() {

    if (confettiCelebrated) return;

    confettiCelebrated = true;
    playCelebrationSound().catch(error => {
    console.log("Celebration sound unavailable:", error);
});

    loadConfettiLibrary()
        .then(startConfetti)
        .catch(error => console.log("Celebration confetti unavailable:", error));
}

let confettiCanvas = null;

function startConfetti() {
    if (typeof confetti !== "function") return;

    if (confettiCanvas) confettiCanvas.remove();
    confettiCanvas = document.createElement("canvas");
    confettiCanvas.setAttribute("aria-hidden", "true");
    confettiCanvas.style.cssText =
        "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:10001;";
    document.body.appendChild(confettiCanvas);

    // Draw on our own canvas without the library's worker.
    // Our Content Security Policy blocks worker scripts from blob: URLs.
    const fireConfetti = confetti.create(confettiCanvas, {
        resize: true,
        useWorker: false
    });

    const duration = 3000;
    const end = Date.now() + duration;

    const colors = [
        "#FF0000",
        "#A8242B",
        "#FFD700",
        "#FFC107",
        "#DAA520"
    ];

    function frame() {

        // Confetti from the left side
        fireConfetti({
            particleCount: 5,
            angle: 60,
            spread: 70,
            startVelocity: 55,
            origin: { x: 0, y: 0.7 },
            colors: colors
        });

        // Confetti from the right side
        fireConfetti({
            particleCount: 5,
            angle: 120,
            spread: 70,
            startVelocity: 55,
            origin: { x: 1, y: 0.7 },
            colors: colors
        });

        if (Date.now() < end) {
            requestAnimationFrame(frame);
        }
    }

    frame();

    setTimeout(() => {
        confettiCanvas?.remove();
        confettiCanvas = null;
    }, duration + 5000);
}

function showCongratulations() {
    const popup = document.getElementById("congrats-popup");
    if (!popup || !popup.hidden) return;

    previousFocus = document.activeElement;
    popup.hidden = false;
    popup.querySelector(".congrats-close").focus();

    // Launch red and gold confetti
    launchConfetti();
}
function closeCongratulations() {
    const popup = document.getElementById("congrats-popup");
    if (!popup) return;

    popup.hidden = true;
    const submitButton = document.getElementById("submit-checklist");
    const target = previousFocus &&
        previousFocus !== document.body &&
        previousFocus.isConnected &&
        !previousFocus.disabled
        ? previousFocus
        : submitButton;
    if (target && !target.disabled) target.focus();
    previousFocus = null;
}

document.addEventListener("keydown", event => {
    const signInPrompt = document.getElementById("checklist-signin-prompt");
    if (signInPrompt && !signInPrompt.hidden) {
        if (event.key === "Escape") {
            event.preventDefault();
            closeChecklistSignInPrompt();
        } else if (event.key === "Tab") {
            const focusable = Array.from(
                signInPrompt.querySelectorAll('a[href], button:not(:disabled)')
            );
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
        return;
    }

    const popup = document.getElementById("congrats-popup");
    if (!popup || popup.hidden) return;

    if (event.key === "Escape") closeCongratulations();
    if (event.key === "Tab") {
        const focusable = Array.from(
            popup.querySelectorAll(".congrats-actions button:not(:disabled)")
        );
        if (!focusable.length) return;
        event.preventDefault();
        const currentIndex = focusable.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        const nextIndex = currentIndex === -1
            ? 0
            : (currentIndex + step + focusable.length) % focusable.length;
        focusable[nextIndex].focus();
    }
});

document.addEventListener("DOMContentLoaded", () => {
    const congratsPopup = document.getElementById("congrats-popup");
    if (congratsPopup) {
        congratsPopup.querySelector(".congrats-close")?.addEventListener("click", () => {
            window.location.href = "home.html";
        });
        congratsPopup.querySelector(".congrats-explore")?.addEventListener("click", () => {
            window.location.href = "information.html";
        });
        congratsPopup.querySelector(".congrats-stay")?.addEventListener("click", closeCongratulations);
    }

    const checkboxes = Array.from(document.querySelectorAll(".task-item"));
    const legacyItemIdMap = {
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
    function normalizeChecklistAnswers(answers) {
        if (!answers || typeof answers !== "object" || Array.isArray(answers)) return {};

        const normalized = { ...answers };
        Object.entries(legacyItemIdMap).forEach(([legacyId, currentId]) => {
            if (
                !Object.prototype.hasOwnProperty.call(normalized, currentId) &&
                Object.prototype.hasOwnProperty.call(normalized, legacyId)
            ) {
                normalized[currentId] = normalized[legacyId];
            }
        });
        return normalized;
    }
    const checklistTabs = Array.from(document.querySelectorAll(".checklist-tab"));
    const checklistReturnStateKey = "buildSJ.checklist.return";
    let checklistReturnState = null;
    try {
        const savedState = sessionStorage.getItem(checklistReturnStateKey);
        sessionStorage.removeItem(checklistReturnStateKey);
        if (savedState) {
            const parsedState = JSON.parse(savedState);
            if (
                parsedState &&
                typeof parsedState.scrollY === "number" &&
                Number.isFinite(parsedState.scrollY) &&
                parsedState.scrollY >= 0 &&
                (typeof parsedState.anchorTop !== "number" ||
                    Number.isFinite(parsedState.anchorTop))
            ) {
                checklistReturnState = parsedState;
            }
        }
    } catch (error) {
        console.warn("Could not restore your checklist position:", error.message || error);
    }
    const progressBar = document.getElementById("progress-bar");
    const progressText = document.getElementById("progress-text");
    const readinessSummary = document.getElementById("readiness-next-summary");
    const readinessButton = document.getElementById("readiness-next-button");
    const submitButton = document.getElementById("submit-checklist");
    const submitStatus = document.getElementById("submit-status");
    const signInPrompt = document.getElementById("checklist-signin-prompt");
    const reducedMotionMedia = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let previousProgressPercentage = null;
    let progressAnimationFrame = 0;
    let progressAnimation = null;
    let progressIntroStarted = false;
    let progressObserver = null;
    let progressTarget = null;
    let progressDisplayed = { checkedCount: 0, percentage: 0 };
    const PROGRESS_INTRO_DURATION = 900;
    const PROGRESS_UPDATE_DURATION = 200;
    const PROGRESS_INTRO_EASING = "cubic-bezier(0.2, 0.65, 0.3, 1)";
    const PROGRESS_UPDATE_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";

    if (!checkboxes.length || !submitButton || !progressBar || !progressText || !submitStatus) return;

    const progressTrack = progressBar.closest(".progress-track");
    let progressFill = null;
    if (progressTrack) {
        progressFill = document.createElement("span");
        progressFill.className = "progress-visual-fill";
        progressFill.setAttribute("aria-hidden", "true");
        progressTrack.classList.add("has-visual-fill");
        progressTrack.appendChild(progressFill);
        progressFill.style.transform = "scaleX(0)";
    }

    function progressMotionAllowed() {
        return !(reducedMotionMedia && reducedMotionMedia.matches);
    }

    function createProgressEase(x1, y1, x2, y2) {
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

    const progressIntroEase = createProgressEase(0.2, 0.65, 0.3, 1);
    const progressUpdateEase = createProgressEase(0.4, 0, 0.2, 1);

    function writeProgressDisplay(checkedCount, percentage) {
        progressText.textContent = `${percentage}% (${checkedCount} of ${checkboxes.length} items)`;
        if (progressFill) {
            progressFill.style.transform = `scaleX(${percentage / 100})`;
        } else {
            progressBar.value = percentage;
        }
    }

    function stopProgressAnimation() {
        if (progressAnimationFrame) {
            window.cancelAnimationFrame(progressAnimationFrame);
            progressAnimationFrame = 0;
        }
        if (progressAnimation) {
            progressAnimation.cancel();
            progressAnimation = null;
        }
    }

    function setProgressInstantly(checkedCount, percentage) {
        stopProgressAnimation();
        progressDisplayed = { checkedCount, percentage };
        writeProgressDisplay(checkedCount, percentage);
        progressBar.value = percentage;
    }

    function animateProgressTo(checkedCount, percentage, duration, easing, ease) {
        stopProgressAnimation();
        const fromChecked = progressDisplayed.checkedCount;
        const fromPercentage = progressDisplayed.percentage;
        const fromFraction = fromPercentage / 100;
        const toFraction = percentage / 100;
        if (
            !progressFill ||
            !progressMotionAllowed() ||
            typeof progressFill.animate !== "function" ||
            typeof window.requestAnimationFrame !== "function" ||
            (fromChecked === checkedCount && fromPercentage === percentage)
        ) {
            setProgressInstantly(checkedCount, percentage);
            return;
        }
        const animation = progressFill.animate(
            [
                { transform: `scaleX(${fromFraction})` },
                { transform: `scaleX(${toFraction})` }
            ],
            { duration, easing, fill: "both" }
        );
        progressAnimation = animation;
        function finish() {
            setProgressInstantly(checkedCount, percentage);
        }
        function step() {
            if (!progressMotionAllowed()) {
                finish();
                return;
            }
            const current = typeof animation.currentTime === "number" ? animation.currentTime : 0;
            const progress = Math.min(Math.max(current / duration, 0), 1);
            const eased = ease(progress);
            const shownChecked = Math.round(fromChecked + (checkedCount - fromChecked) * eased);
            const shownPercentage = Math.round(fromPercentage + (percentage - fromPercentage) * eased);
            progressDisplayed = { checkedCount: shownChecked, percentage: shownPercentage };
            writeProgressDisplay(shownChecked, shownPercentage);
            if (progress < 1) {
                progressAnimationFrame = window.requestAnimationFrame(step);
            } else {
                finish();
            }
        }
        progressAnimationFrame = window.requestAnimationFrame(step);
    }

    function revealProgressIntro() {
        if (progressObserver) {
            progressObserver.disconnect();
            progressObserver = null;
        }
        progressIntroStarted = true;
        if (!progressTarget) return;
        animateProgressTo(
            progressTarget.checkedCount,
            progressTarget.percentage,
            PROGRESS_INTRO_DURATION,
            PROGRESS_INTRO_EASING,
            progressIntroEase
        );
    }

    function watchProgressForIntro() {
        if (progressObserver || progressIntroStarted) return;
        if (!progressMotionAllowed()) {
            progressIntroStarted = true;
            if (progressTarget) {
                setProgressInstantly(progressTarget.checkedCount, progressTarget.percentage);
            }
            return;
        }
        if (!("IntersectionObserver" in window) || !progressTrack) {
            revealProgressIntro();
            return;
        }
        progressObserver = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            revealProgressIntro();
        }, { threshold: 0.15 });
        progressObserver.observe(progressTrack);
    }

    const pendingSaves = new Set();
    let submitInProgress = false;
    function refreshSubmitButtonState() {
        submitButton.disabled = submitInProgress || pendingSaves.size > 0;
    }

    const legacyStorageKey = checkbox => `buildSJ.checklist.${checkbox.id}`;
    function readStorage(key) {
        try {
            return localStorage.getItem(key);
        } catch (error) {
            return null;
        }
    }
    function writeStorage(key, value) {
        try {
            localStorage.setItem(key, value);
            return true;
        } catch (error) {
            return false;
        }
    }
    function removeStorage(key) {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            // Browser storage is blocked; nothing to clear.
        }
    }
    function getLegacyLocalAnswer(checkbox) {
        const currentValue = readStorage(legacyStorageKey(checkbox));
        if (currentValue === "true" || currentValue === "false") return currentValue;

        const oldItemId = Object.entries(legacyItemIdMap)
            .find(([, newItemId]) => newItemId === checkbox.id)?.[0];
        return oldItemId
            ? readStorage(`buildSJ.checklist.${oldItemId}`)
            : null;
    }
    function getSupabaseClient() {
        try {
            return typeof supabaseClient === "undefined" ? null : supabaseClient;
        } catch (error) {
            return null;
        }
    }
    async function readSession(client) {
        if (!client) return null;
        try {
            const { data, error } = await client.auth.getSession();
            if (error) throw error;
            return data.session || null;
        } catch (error) {
            console.error("Could not check the signed-in session:", error.message || error);
            return null;
        }
    }
    signInPrompt?.querySelector(".checklist-signin-dismiss")
        .addEventListener("click", closeChecklistSignInPrompt);
    signInPrompt?.addEventListener("click", event => {
        if (event.target === signInPrompt) closeChecklistSignInPrompt();
    });

    function saveChecklistReturnState() {
        const selectedTab = checklistTabs.find(tab =>
            tab.getAttribute("aria-selected") === "true"
        );
        const selectedPanel = selectedTab &&
            document.getElementById(selectedTab.getAttribute("aria-controls"));
        const visibleItem = selectedPanel &&
            Array.from(selectedPanel.querySelectorAll(".checklist-item")).find(item => {
                const rect = item.getBoundingClientRect();
                return rect.bottom > 0 && rect.top < window.innerHeight;
            });
        const anchorCheckbox = visibleItem && visibleItem.querySelector(".task-item");
        const anchorTop = visibleItem
            ? visibleItem.getBoundingClientRect().top
            : null;
        try {
            sessionStorage.setItem(checklistReturnStateKey, JSON.stringify({
                tabId: selectedTab ? selectedTab.id : "",
                scrollY: window.scrollY,
                anchorId: anchorCheckbox ? anchorCheckbox.id : "",
                anchorTop
            }));
        } catch (error) {
            console.warn("Could not save your checklist position:", error.message || error);
        }
    }

    window.addEventListener("pagehide", saveChecklistReturnState);

    const checklistTabsContainer = document.querySelector(".checklist-page .checklist-tabs");
    let sectionSwitchAnimation = null;

    function activateChecklistTab(selectedTab, moveFocus = false) {
        const container = checklistTabsContainer;
        const changed = selectedTab.getAttribute("aria-selected") !== "true";
        const startHeight = container ? container.getBoundingClientRect().height : 0;

        checklistTabs.forEach(tab => {
            const isSelected = tab === selectedTab;
            const panel = document.getElementById(tab.getAttribute("aria-controls"));

            tab.setAttribute("aria-selected", String(isSelected));
            tab.tabIndex = isSelected ? 0 : -1;
            if (panel) panel.hidden = !isSelected;
        });

        if (sectionSwitchAnimation) {
            sectionSwitchAnimation.cancel();
            sectionSwitchAnimation = null;
        }
        if (container) {
            container.style.removeProperty("overflow");
            const canAnimate = changed &&
                typeof container.animate === "function" &&
                !(reducedMotionMedia && reducedMotionMedia.matches);
            const endHeight = canAnimate ? container.getBoundingClientRect().height : startHeight;
            if (canAnimate && startHeight && endHeight && Math.abs(endHeight - startHeight) > 1) {
                container.style.overflow = "hidden";
                const animation = container.animate(
                    [{ height: `${startHeight}px` }, { height: `${endHeight}px` }],
                    { duration: 220, easing: "ease-out" }
                );
                sectionSwitchAnimation = animation;
                animation.addEventListener("finish", () => {
                    if (sectionSwitchAnimation !== animation) return;
                    sectionSwitchAnimation = null;
                    container.style.removeProperty("overflow");
                });
            }
        }

        if (moveFocus) selectedTab.focus();
        saveChecklistReturnState();
    }

    function initializeChecklistTabs() {
        if (!checklistTabs.length) return;

        checklistTabs.forEach((tab, index) => {
            tab.addEventListener("click", () => activateChecklistTab(tab));
            tab.addEventListener("keydown", event => {
                let nextIndex = index;
                if (event.key === "ArrowRight") nextIndex = (index + 1) % checklistTabs.length;
                else if (event.key === "ArrowLeft") nextIndex = (index - 1 + checklistTabs.length) % checklistTabs.length;
                else if (event.key === "Home") nextIndex = 0;
                else if (event.key === "End") nextIndex = checklistTabs.length - 1;
                else return;

                event.preventDefault();
                activateChecklistTab(checklistTabs[nextIndex], true);
            });
        });

        const returnTab = checklistReturnState &&
            checklistTabs.find(tab => tab.id === checklistReturnState.tabId);
        const selectedTab = returnTab ||
            checklistTabs.find(tab => tab.getAttribute("aria-selected") === "true") ||
            checklistTabs[0];
        activateChecklistTab(selectedTab);
        if (checklistReturnState && !window.location.hash) {
            window.requestAnimationFrame(() => {
                const anchor = checklistReturnState.anchorId &&
                    document.getElementById(checklistReturnState.anchorId);
                const anchorItem = anchor && anchor.closest(".checklist-item");
                const anchorOffset = anchorItem &&
                    typeof checklistReturnState.anchorTop === "number"
                    ? anchorItem.getBoundingClientRect().top - checklistReturnState.anchorTop
                    : 0;
                window.scrollTo({
                    top: anchorItem ? window.scrollY + anchorOffset : checklistReturnState.scrollY,
                    behavior: "instant"
                });
            });
        }
    }

    function updateTabProgress() {
        checklistTabs.forEach(tab => {
            const panel = document.getElementById(tab.getAttribute("aria-controls"));
            const counter = tab.querySelector("[data-tab-count]");
            if (!panel || !counter) return;

            const items = Array.from(panel.querySelectorAll(".task-item"));
            const complete = items.filter(item => item.checked).length;
            counter.textContent = `${complete}/${items.length}`;
            counter.setAttribute("aria-label", `${complete} of ${items.length} complete`);
            tab.classList.toggle("is-finished", items.length > 0 && complete === items.length);
        });
    }

    function getProgressState() {
        const checkedCount = checkboxes.filter(checkbox => checkbox.checked).length;
        const percentage = Math.round((checkedCount / checkboxes.length) * 100);
        return { checkedCount, percentage };
    }

    function updateReadinessNextSteps() {
        const remaining = checkboxes.filter(checkbox => !checkbox.checked);

        if (!remaining.length) {
            readinessSummary.textContent = `All ${checkboxes.length} items are checked.`;
            readinessButton.hidden = true;
            return;
        }

        const label = remaining[0].labels && remaining[0].labels[0];
        const title = label
            ? Array.from(label.childNodes)
                .filter(node => node.nodeType === Node.TEXT_NODE)
                .map(node => node.textContent)
                .join(" ")
                .replace(/\s+/g, " ")
                .trim()
            : remaining[0].id;
        readinessSummary.textContent = `Next up: ${title}`;
        readinessButton.hidden = false;
        readinessButton.disabled = false;
    }

    function updateProgress() {
        const { checkedCount, percentage } = getProgressState();
        const prefersReducedMotion = !progressMotionAllowed();
        if (checkedCount >= checkboxes.length - 2 && !confettiCelebrated) {
            loadConfettiLibrary().catch(() => {});
        }
        if (
            !prefersReducedMotion &&
            previousProgressPercentage !== null &&
            [25, 50, 70, 100].some(milestone =>
                previousProgressPercentage < milestone && percentage >= milestone
            )
        ) {
            progressBar.classList.remove("motion-progress-milestone");
            progressTrack?.classList.remove("motion-progress-milestone");
            window.requestAnimationFrame(() => {
                progressBar.classList.add("motion-progress-milestone");
                progressTrack?.classList.add("motion-progress-milestone");
            });
        }

        progressBar.value = percentage;
        progressBar.setAttribute(
            "aria-valuetext",
            `${checkedCount} of ${checkboxes.length} items complete (${percentage}%)`
        );
        progressBar.classList.toggle("not-started", percentage <= 25);
        progressBar.classList.toggle("below-halfway", percentage > 25 && percentage < 50);
        progressBar.classList.toggle("halfway-past", percentage >= 50 && percentage < 70);
        progressBar.classList.toggle("almost-done", percentage >= 70 && percentage < 100);
        progressBar.classList.toggle("complete", percentage === 100);
        updateTabProgress();
        updateReadinessNextSteps();

        const targetChanged = !progressTarget ||
            progressTarget.checkedCount !== checkedCount ||
            progressTarget.percentage !== percentage;
        progressTarget = { checkedCount, percentage };
        previousProgressPercentage = percentage;

        if (!progressMotionAllowed()) {
            progressIntroStarted = true;
            if (progressObserver) {
                progressObserver.disconnect();
                progressObserver = null;
            }
            setProgressInstantly(checkedCount, percentage);
            return;
        }

        if (!progressIntroStarted) {
            progressDisplayed = { checkedCount: 0, percentage: 0 };
            writeProgressDisplay(0, 0);
            watchProgressForIntro();
            return;
        }

        if (targetChanged) {
            animateProgressTo(
                checkedCount,
                percentage,
                PROGRESS_UPDATE_DURATION,
                PROGRESS_UPDATE_EASING,
                progressUpdateEase
            );
        }
    }

    progressBar.addEventListener("animationend", event => {
        if (event.animationName === "motion-progress-pulse") {
            progressBar.classList.remove("motion-progress-milestone");
            progressTrack?.classList.remove("motion-progress-milestone");
        }
    });

    async function saveAnswer(checkbox, checked) {
        const client = getSupabaseClient();
        if (!client) throw new Error("Supabase is not available.");
        const { error } = await client.rpc("set_checklist_answer", {
            p_item_id: checkbox.id,
            p_checked: checked
        });
        if (error) throw error;
    }

    async function fetchSavedAnswers(session) {
        const client = getSupabaseClient();
        if (!client) throw new Error("Supabase is not available.");
        const { data, error } = await client
            .from("profiles")
            .select("checklist_answers")
            .eq("id", session.user.id)
            .maybeSingle();
        if (error) throw error;
        return normalizeChecklistAnswers(data?.checklist_answers);
    }

    async function loadAnswers(session) {
        const client = getSupabaseClient();
        if (!client) throw new Error("Supabase is not available.");
        const { data, error } = await client
            .from("profiles")
            .select("checklist_answers, tasks_completed")
            .eq("id", session.user.id)
            .maybeSingle();

        if (error) throw error;

        const storedAnswers = data?.checklist_answers;
        const answers = normalizeChecklistAnswers(storedAnswers);

        const hasSavedAnswers = Object.keys(answers).some(id =>
            checkboxes.some(checkbox => checkbox.id === id)
        );
        const savedCheckedCount = checkboxes.filter(checkbox =>
            answers[checkbox.id] === true
        ).length;
        const hasLegacyTotalOnlyProgress = Number(data?.tasks_completed || 0) > savedCheckedCount;

        const migrationKey = `buildSJ.checklist.migrated.${session.user.id}`;
        const migrationInProgress = readStorage(migrationKey) === "true";
        const legacyAnswers = checkboxes
            .map(checkbox => ({
                checkbox,
                value: getLegacyLocalAnswer(checkbox)
            }))
            .filter(answer => answer.value === "true" || answer.value === "false");
        const hasLocalCheckedAnswers = legacyAnswers.some(answer => answer.value === "true");
        const hasBackfilledEmptyAnswers = hasSavedAnswers && savedCheckedCount === 0;
        const shouldImportLegacyAnswers =
            !hasSavedAnswers ||
            hasLegacyTotalOnlyProgress ||
            migrationInProgress ||
            (hasBackfilledEmptyAnswers && hasLocalCheckedAnswers);
        let importedLegacyAnswers = false;

        if (
            shouldImportLegacyAnswers &&
            legacyAnswers.length
        ) {
            importedLegacyAnswers = true;
            writeStorage(migrationKey, "true");

            for (const answer of legacyAnswers) {
                if (
                    hasSavedAnswers &&
                    !hasLegacyTotalOnlyProgress &&
                    !migrationInProgress &&
                    !hasBackfilledEmptyAnswers &&
                    Object.prototype.hasOwnProperty.call(answers, answer.checkbox.id)
                ) {
                    continue;
                }
                await saveAnswer(answer.checkbox, answer.value === "true");
                answers[answer.checkbox.id] = answer.value === "true";
            }

            legacyAnswers.forEach(answer => {
                removeStorage(legacyStorageKey(answer.checkbox));
                const oldItemId = Object.entries(legacyItemIdMap)
                    .find(([, newItemId]) => newItemId === answer.checkbox.id)?.[0];
                if (oldItemId) {
                    removeStorage(`buildSJ.checklist.${oldItemId}`);
                }
            });
            removeStorage(migrationKey);
            submitStatus.textContent = "Your checklist is saved to your account.";
        }

        checkboxes.forEach(checkbox => {
            checkbox.checked = answers[checkbox.id] === true;
        });

        if (
            !importedLegacyAnswers &&
            data?.tasks_completed > checkboxes.filter(checkbox => answers[checkbox.id] === true).length
        ) {
            submitStatus.textContent = "We saved your overall progress, but not each item. Open the checklist in the browser you used before to sync everything.";
        }
    }

    async function initializeChecklist() {
        checkboxes.forEach(checkbox => {
            checkbox.disabled = true;
        });
        submitButton.disabled = true;

        try {
            const client = getSupabaseClient();
            const session = await readSession(client);

            if (session) {
                await loadAnswers(session);
                if (!submitStatus.textContent) {
                    submitStatus.textContent = "Your saved checklist is ready.";
                }
            } else {
                checkboxes.forEach(checkbox => {
                    checkbox.checked = getLegacyLocalAnswer(checkbox) === "true";
                });
                submitStatus.textContent =
                    "Your checklist stays in this browser. Sign in to save it to your account.";
            }
        } catch (error) {
            console.error("Could not load checklist data:", error.message || error);
            submitStatus.textContent = "We couldn't load your saved checklist. Refresh the page to try again.";
            readinessSummary.textContent =
                "We couldn't load your saved checklist. Refresh the page to see what's next.";
            readinessButton.disabled = true;
            return;
        }

        updateProgress();
        checkboxes.forEach(checkbox => {
            let savedChecked = checkbox.checked;
            checkbox.disabled = false;

            checkbox.addEventListener("change", () => {
                const requestedValue = checkbox.checked;
                const previousCount = getProgressState().checkedCount + (savedChecked ? 1 : -1);
                checkbox.disabled = true;
                let savePromise;
                savePromise = (async () => {
                try {
                    const client = getSupabaseClient();
                    const session = await readSession(client);

                    if (!session) {
                        const savedLocally = writeStorage(
                            legacyStorageKey(checkbox),
                            String(requestedValue)
                        );
                        const oldItemId = Object.entries(legacyItemIdMap)
                            .find(([, newItemId]) => newItemId === checkbox.id)?.[0];
                        if (oldItemId) {
                            removeStorage(`buildSJ.checklist.${oldItemId}`);
                        }
                        savedChecked = requestedValue;
                        updateProgress();
                        const completedAfter = getProgressState().checkedCount === checkboxes.length;
                        submitStatus.textContent = !savedLocally
                            ? "Your checklist changed, but this browser is blocking storage, so it won't be kept after you reload."
                            : completedAfter
                                ? "Your checklist is complete in this browser. Sign in to save it to your account."
                                : "Your checklist is saved in this browser. Sign in to save it to your account.";
                        if (completedAfter) showChecklistSignInPrompt(checkbox);
                        return;
                    }

                    await saveAnswer(checkbox, requestedValue);
                    savedChecked = requestedValue;
                    updateProgress();
                    submitStatus.textContent = "Saved. Your checklist is up to date across your devices.";
                    const completedBefore = previousCount === checkboxes.length;
const completedAfter = getProgressState().checkedCount === checkboxes.length;


// Allow another celebration if an item is unchecked
if (!completedAfter) {
    confettiCelebrated = false;
}

// Refresh neighborhood progress
if (completedBefore !== completedAfter) {
    window.neighborhoodProgress?.refresh();
}
                } catch (error) {
                    checkbox.checked = savedChecked;
                    updateProgress();
                    console.error("Could not save checklist answer:", error.message || error);
                    submitStatus.textContent = "We couldn't sync that change. Please try again.";
                } finally {
                    checkbox.disabled = submitInProgress;
                    pendingSaves.delete(savePromise);
                    refreshSubmitButtonState();
                }
                })();
                pendingSaves.add(savePromise);
                refreshSubmitButtonState();
            });
        });

        refreshSubmitButtonState();
        updateProgress();
    }

    submitButton.addEventListener("click", async () => {
        if (submitInProgress) return;
        submitInProgress = true;
        refreshSubmitButtonState();
        checkboxes.forEach(checkbox => {
            checkbox.disabled = true;
        });
        submitStatus.textContent = "Saving your checklist…";

        try {
            if (pendingSaves.size) {
                await Promise.allSettled(Array.from(pendingSaves));
            }
            const client = getSupabaseClient();
            const session = await readSession(client);
            if (!session) {
                submitStatus.textContent =
                    "Your checklist is saved in this browser. Sign in to save it to your account.";
                showChecklistSignInPrompt(submitButton);
                return;
            }

            // Each change is saved right away. Reload the saved answers instead
            // of writing this tab's copy, which could overwrite changes from
            // another tab or device.
            const savedAnswers = await fetchSavedAnswers(session);
            checkboxes.forEach(checkbox => {
                checkbox.checked = savedAnswers[checkbox.id] === true;
            });
            updateProgress();

            const { percentage } = getProgressState();
            submitStatus.textContent = `Your checklist is ${percentage}% complete and saved.`;

            if (percentage === 100) {
                submitStatus.textContent = `All ${checkboxes.length} items are checked. Give your supplies and plan one last look.`;
                showCongratulations();
            }

            window.neighborhoodProgress?.refresh();
        } catch (error) {
            console.error("Could not submit checklist:", error.message || error);
            submitStatus.textContent = "We couldn't save your checklist. Please try again.";
        } finally {
            submitInProgress = false;
            refreshSubmitButtonState();
            checkboxes.forEach(checkbox => {
                checkbox.disabled = false;
            });
        }
    });

    readinessButton.addEventListener("click", () => {
        const nextCheckbox = checkboxes.find(checkbox => !checkbox.checked);
        if (!nextCheckbox) return;

        const panel = nextCheckbox.closest('[role="tabpanel"]');
        const tab = panel && checklistTabs.find(candidate =>
            candidate.getAttribute("aria-controls") === panel.id
        );
        if (tab) activateChecklistTab(tab);

        nextCheckbox.focus({ preventScroll: true });
        const reduceMotion = !reducedMotionMedia || reducedMotionMedia.matches;
        nextCheckbox.scrollIntoView({
            block: "center",
            behavior: reduceMotion ? "auto" : "smooth"
        });
        const targetItem = nextCheckbox.closest(".checklist-item");
        if (targetItem) {
            targetItem.classList.remove("is-jump-target");
            void targetItem.offsetWidth;
            targetItem.classList.add("is-jump-target");
            targetItem.addEventListener("animationend", () => {
                targetItem.classList.remove("is-jump-target");
            }, { once: true });
        }
    });

    initializeChecklistTabs();
    initializeChecklist();
});
