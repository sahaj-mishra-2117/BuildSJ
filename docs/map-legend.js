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
})();
