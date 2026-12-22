/* =========================================================
   Genomic surveillance page: two small interactive figures.
   Both use invented data and say so in their captions.
     1. #demo-layers     the same 24 cases as counts, as genetic
                         clusters, and by place and week
     2. #demo-threshold  a minimum spanning tree whose clusters
                         follow the threshold slider
   ========================================================= */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function el(name, attrs, parent, text) {
    var n = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text !== undefined) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }

  /* ---------- 1. Cases, genomes, epidemiology ---------- */
  function initLayers(root) {
    var svg = root.querySelector("svg");

    // g: genetic cluster (a, b, or s = single). p: place row. w: week 1 to 12.
    var cases = [
      { g: "a", p: 0, w: 1 }, { g: "a", p: 0, w: 2 }, { g: "a", p: 0, w: 4 }, { g: "a", p: 0, w: 5 },
      { g: "a", p: 1, w: 7 }, { g: "a", p: 1, w: 8 }, { g: "a", p: 1, w: 10 }, { g: "a", p: 1, w: 11 },
      { g: "b", p: 2, w: 8 }, { g: "b", p: 2, w: 9 }, { g: "b", p: 2, w: 9 }, { g: "b", p: 2, w: 10 },
      { g: "b", p: 2, w: 10 }, { g: "b", p: 2, w: 11 },
      { g: "s", p: 0, w: 3 }, { g: "s", p: 0, w: 9 }, { g: "s", p: 0, w: 12 }, { g: "s", p: 1, w: 2 },
      { g: "s", p: 1, w: 5 }, { g: "s", p: 1, w: 12 }, { g: "s", p: 2, w: 1 }, { g: "s", p: 2, w: 4 },
      { g: "s", p: 2, w: 6 }, { g: "s", p: 2, w: 12 }
    ];
    // Positions in the network view, in the same order.
    var net = [
      [104, 96], [104, 52], [146, 74], [148, 120], [108, 142], [64, 126], [58, 80], [70, 42],
      [272, 92], [272, 48], [314, 78], [300, 130], [246, 132], [230, 76],
      [28, 190], [80, 214], [130, 190], [176, 226], [192, 170], [232, 206], [286, 186], [338, 176], [326, 232], [44, 250]
    ];
    var X0 = 74, DX = 25.5;
    function wx(w) { return X0 + (w - 1) * DX; }

    // View 1: stack the cases of each week.
    var height = {};
    var order = cases.map(function (c, i) { return i; }).sort(function (i, j) { return cases[i].w - cases[j].w; });
    var count = [];
    order.forEach(function (i) {
      var w = cases[i].w;
      height[w] = (height[w] || 0) + 1;
      count[i] = [wx(w), 188 - (height[w] - 1) * 24];
    });
    // View 3: place rows, two cases in the same row and week sit one above the other.
    var rowY = [62, 140, 218], seen = {};
    var place = cases.map(function (c) {
      var k = c.p + "-" + c.w;
      seen[k] = (seen[k] || 0) + 1;
      var twin = cases.filter(function (o) { return o.p === c.p && o.w === c.w; }).length > 1;
      return [wx(c.w), rowY[c.p] + (twin ? (seen[k] === 1 ? -11 : 11) : 0)];
    });
    var views = { 1: count, 2: net, 3: place };

    var axis = el("g", { "class": "axis" }, svg);
    el("line", { x1: 60, y1: 270, x2: 368, y2: 270 }, axis);
    [1, 4, 8, 12].forEach(function (w) { el("text", { x: wx(w), y: 288, "text-anchor": "middle" }, axis, w === 1 ? "Week 1" : w); });

    el("text", { "class": "count", x: 60, y: 146 }, axis, "Cases per week");

    var rows = el("g", { "class": "rows" }, svg);
    ["Hospital A", "Hospital B", "Community"].forEach(function (t, i) {
      el("rect", { x: 2, y: rowY[i] - 34, width: 376, height: 68, rx: 8 }, rows);
      el("text", { x: 10, y: rowY[i] - 18 }, rows, t);
    });
    // The suspected transfer from hospital A to hospital B.
    el("path", { "class": "move", d: "M" + wx(5) + " 74 C" + wx(6) + " 78 " + wx(6) + " 138 " + (wx(7) - 11) + " 140" }, rows);

    var links = el("g", { "class": "links" }, svg);
    net.forEach(function (p, i) {
      var g = cases[i].g;
      if (g === "s") return;
      var hub = net[g === "a" ? 0 : 8];
      if (hub !== p) el("line", { x1: hub[0], y1: hub[1], x2: p[0], y2: p[1], "class": g }, links);
    });

    var dots = cases.map(function (c, i) {
      var d = el("circle", { r: 9, "class": "dot " + c.g }, svg);
      d.style.transitionDelay = reduced ? "0s" : (i % 8) * 0.03 + "s";
      return d;
    });

    var buttons = [].slice.call(root.querySelectorAll("[data-step]"));
    var texts = [].slice.call(root.querySelectorAll("[data-text]"));
    function show(step) {
      svg.setAttribute("data-view", step);
      dots.forEach(function (d, i) {
        d.style.transform = "translate(" + views[step][i][0] + "px," + views[step][i][1] + "px)";
      });
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-step") === String(step) ? "true" : "false"); });
      texts.forEach(function (t) { t.classList.toggle("on", t.getAttribute("data-text") === String(step)); });
    }

    var timers = [];
    function stop() { timers.forEach(clearTimeout); timers = []; }
    buttons.forEach(function (b) {
      b.addEventListener("click", function () { stop(); show(+b.getAttribute("data-step")); });
    });
    root.querySelector("[data-play]").addEventListener("click", function () {
      stop();
      show(1);
      timers.push(setTimeout(function () { show(2); }, 2200), setTimeout(function () { show(3); }, 6800));
    });
    show(1);
  }

  /* ---------- 2. Threshold slider ---------- */
  function initThreshold(root) {
    var svg = root.querySelector("svg");
    var nodes = [
      [64, 74], [112, 40], [118, 108], [48, 134], [164, 66],
      [262, 62], [316, 34], [334, 90], [278, 116],
      [88, 222], [146, 196], [160, 244],
      [246, 196], [318, 226]
    ];
    // Edges of the minimum spanning tree: from, to, allele differences. Cutting a minimum
    // spanning tree at a threshold gives exactly the single-linkage clusters.
    var edges = [
      [0, 1, 2], [0, 2, 1], [0, 3, 4], [1, 4, 3], [4, 5, 11], [5, 6, 2], [5, 7, 5], [5, 8, 3],
      [3, 9, 16], [9, 10, 1], [9, 11, 6], [8, 12, 19], [12, 13, 23]
    ];
    var halo = el("g", { "class": "halo" }, svg);
    var line = el("g", { "class": "edge" }, svg);
    var halos = edges.map(function (e) {
      var a = nodes[e[0]], b = nodes[e[1]];
      el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }, line);
      return el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }, halo);
    });
    var dots = nodes.map(function (n) { return el("circle", { cx: n[0], cy: n[1], r: 9 }, svg); });
    edges.forEach(function (e) {
      var a = nodes[e[0]], b = nodes[e[1]];
      // A little past the middle, so that labels of neighbouring branches keep apart.
      var x = a[0] + (b[0] - a[0]) * .56, y = a[1] + (b[1] - a[1]) * .56;
      var at = el("g", { "class": "w", transform: "translate(" + x + "," + y + ")" }, svg);
      var g = el("g", {}, at); // scaled by --ts in the stylesheet
      el("rect", { x: -10, y: -8, width: 20, height: 16, rx: 5 }, g);
      el("text", { y: 4.3, "text-anchor": "middle" }, g, e[2]);
    });

    var input = root.querySelector("input");
    var out = root.querySelector("output");
    var res = root.querySelector(".gs-result");
    function update() {
      var t = +input.value;
      var group = nodes.map(function (n, i) { return i; });
      edges.forEach(function (e, i) {
        var on = e[2] <= t;
        halos[i].classList.toggle("on", on);
        if (!on) return;
        var from = group[e[1]], to = group[e[0]];
        group = group.map(function (g) { return g === from ? to : g; });
      });
      var size = {};
      group.forEach(function (g) { size[g] = (size[g] || 0) + 1; });
      var clusters = 0, single = 0;
      Object.keys(size).forEach(function (k) { if (size[k] > 1) clusters++; else single++; });
      dots.forEach(function (d, i) { d.classList.toggle("on", size[group[i]] > 1); });
      out.textContent = t + (t === 1 ? " allele" : " alleles");
      res.textContent = (clusters === 0 ? "No clusters" : clusters + (clusters === 1 ? " cluster" : " clusters")) + ", " +
        (single === 0 ? "no isolate" : single + (single === 1 ? " isolate" : " isolates")) + " on " + (single > 1 ? "their" : "its") + " own";
      input.setAttribute("aria-valuetext", out.textContent);
      input.style.setProperty("--fill", t / input.max);
    }
    input.addEventListener("input", update);
    update();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var a = document.getElementById("demo-layers");
    var b = document.getElementById("demo-threshold");
    if (a) initLayers(a);
    if (b) initThreshold(b);

    // Run the One Health animation only once it is on screen.
    var oh = document.querySelector(".gs-oh-svg");
    if (oh && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) {
        if (es.some(function (e) { return e.isIntersecting; })) { oh.classList.add("run"); io.disconnect(); }
      }, { threshold: 0.4 });
      io.observe(oh);
    }
  });
})();
