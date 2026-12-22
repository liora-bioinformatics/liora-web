/* =========================================================
   Open source page: stage picker for "The life of a research tool".
   Without this script every stage is listed one below the other.
   ========================================================= */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var root = document.querySelector("[data-life]");
    if (!root) return;
    var tabs = [].slice.call(root.querySelectorAll("[data-step]"));
    var panels = [].slice.call(root.querySelectorAll("[data-panel]"));

    function show(step) {
      root.setAttribute("data-current", step);
      tabs.forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-step") === step ? "true" : "false");
      });
      panels.forEach(function (p) {
        p.classList.toggle("is-current", p.getAttribute("data-panel") === step);
      });
    }

    tabs.forEach(function (b) {
      b.addEventListener("click", function () { show(b.getAttribute("data-step")); });
    });

    root.classList.add("is-ready");
    show("3");
  });
})();
