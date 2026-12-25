document.addEventListener("DOMContentLoaded", function () {

    const nav = document.querySelector(".site-header .site-nav");

    if (!nav) return;

    const links = nav.querySelector(".nav-links");

    if (!links) return;

    links.id = links.id || "mobile-navigation";

    const menuButton = document.createElement("button");

    menuButton.className = "mobile-menu-toggle";
    menuButton.type = "button";

    menuButton.setAttribute("aria-label", "Open navigation menu");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-controls", links.id);

    menuButton.innerHTML = `
        <span></span>
        <span></span>
        <span></span>
    `;

    nav.insertBefore(menuButton, links);

    nav.classList.add("mobile-ready");

    /* Keep the links and account buttons in one dropdown panel, so the open
       menu sits over the page content and does not push it down on phones. */
    const panel = document.createElement("div");
    panel.className = "mobile-nav-panel";
    nav.insertBefore(panel, links);
    panel.appendChild(links);

    const authActions = nav.querySelector(".auth-actions");
    if (authActions) panel.appendChild(authActions);

    function closeMenu() {
        nav.classList.remove("menu-open");
        menuButton.setAttribute("aria-expanded", "false");
        menuButton.setAttribute("aria-label", "Open navigation menu");
    }

    menuButton.addEventListener("click", function () {

        const isOpen = nav.classList.toggle("menu-open");

        menuButton.setAttribute("aria-expanded", String(isOpen));

        menuButton.setAttribute(
            "aria-label",
            isOpen ? "Close navigation menu" : "Open navigation menu"
        );

    });

    links.querySelectorAll("a").forEach(function (link) {
        link.addEventListener("click", closeMenu);
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && nav.classList.contains("menu-open")) {
            closeMenu();
            menuButton.focus();
        }
    });

    const mobileMedia = window.matchMedia("(max-width: 900px)");
    if (typeof mobileMedia.addEventListener === "function") {
        mobileMedia.addEventListener("change", closeMenu);
    } else if (typeof mobileMedia.addListener === "function") {
        mobileMedia.addListener(closeMenu);
    }

});