(function () {
    var legend = document.querySelector(".map-legend");
    if (legend && window.matchMedia && !window.matchMedia("(max-width: 700px)").matches) {
        legend.setAttribute("open", "");
    }
})();
