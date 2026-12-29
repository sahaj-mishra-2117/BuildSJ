(function () {
    var legend = document.querySelector(".map-legend");
    if (legend && window.matchMedia && !window.matchMedia("(max-width: 700px)").matches) {
        legend.setAttribute("open", "");
    }

    var mapTitle = document.querySelector(".map-title");
    var mapMain = document.getElementById("map-main");
    if (mapTitle && mapMain && mapTitle.tagName === "DETAILS") {
        mapTitle.addEventListener("toggle", function () {
            mapMain.classList.toggle("map-info-open", mapTitle.open);
        });
    }

    function setupChecklistToggle() {
        var panel = document.querySelector(".map-top-neighborhoods");
        if (!panel) return;
        var toggle = panel.querySelector(".map-top-toggle");
        var body = panel.querySelector(".map-top-body");
        if (!toggle || !body) return;

        function setCollapsed(collapsed) {
            panel.classList.toggle("is-collapsed", collapsed);
            toggle.setAttribute("aria-expanded", String(!collapsed));
            toggle.setAttribute("aria-label", collapsed ? "Show completed checklists" : "Hide completed checklists");
            toggle.setAttribute("title", collapsed ? "Show completed checklists" : "Hide completed checklists");
            toggle.textContent = collapsed ? "+" : "−";
        }

        toggle.addEventListener("click", function () {
            setCollapsed(toggle.getAttribute("aria-expanded") === "true");
        });
    }

    function setupLayersClose() {
        var container = document.querySelector(".leaflet-control-layers");
        if (!container) return;
        var list = container.querySelector(".leaflet-control-layers-list") || container;
        if (list.querySelector(".map-layers-close")) return;

        var button = document.createElement("button");
        button.type = "button";
        button.className = "map-layers-close";
        button.setAttribute("aria-label", "Hide layers");
        button.setAttribute("title", "Hide layers");
        button.textContent = "\u2212";
        button.addEventListener("click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            var layerToggle = container.querySelector(".leaflet-control-layers-toggle");
            if (layerToggle) layerToggle.click();
        });
        list.insertBefore(button, list.firstChild);
    }

    function init() {
        setupChecklistToggle();
        setupLayersClose();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
