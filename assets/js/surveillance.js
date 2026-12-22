/* =========================================================
   Bacterial Surveillance platform.
   Everything here is an addition: every page works without it.
   Elements that need JavaScript are marked hidden in the HTML and
   are only shown once this file has set them up.
   No cookies, no storage, no requests except the search index.
   ========================================================= */
(function () {
  "use strict";

  /* The site is served without a frame-ancestors header, so a page that finds
     itself in a frame of another origin breaks out. Same as main.js. */
  try {
    if (window.top !== window.self && window.top.location.origin !== window.location.origin) {
      window.top.location = window.location.href;
    }
  } catch (e) {
    window.top.location = window.location.href;
  }

  var d = document;
  var $ = function (sel, root) { return (root || d).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || d).querySelectorAll(sel)); };
  var show = function (el) { if (el) { el.hidden = false; } };

  d.body.classList.remove("sv-nojs");

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------------- navigation */
  var burger = $(".sv-burger");
  var nav = $("#sv-nav");
  if (burger && nav) {
    burger.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      burger.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (ev) {
      if (ev.target.closest("a")) {
        nav.classList.remove("open");
        burger.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* ---------------------------------------------------- the ring of ten steps */
  var ring = $("#sv-ring");
  if (ring) {
    var labels = $$(".sv-ring-mid > div", ring);
    var nodes = $$("a", ring);
    var idle = $(".sv-ring-mid > div[data-i='x']", ring);
    var highlight = function (i) {
      labels.forEach(function (el) { el.classList.toggle("on", el.getAttribute("data-i") === String(i)); });
      nodes.forEach(function (a) { a.classList.toggle("on", a.getAttribute("data-i") === String(i)); });
    };
    var clear = function () {
      labels.forEach(function (el) { el.classList.toggle("on", el === idle); });
      nodes.forEach(function (a) { a.classList.remove("on"); });
    };
    nodes.forEach(function (a) {
      var i = a.getAttribute("data-i");
      ["mouseenter", "focus"].forEach(function (t) { a.addEventListener(t, function () { highlight(i); }); });
      ["mouseleave", "blur"].forEach(function (t) { a.addEventListener(t, clear); });
    });
    clear();
    /* One pass around the ring after loading, then it stops. */
    if (!reduced) {
      var i = 0;
      var timer = window.setInterval(function () {
        if (i >= nodes.length) {
          window.clearInterval(timer);
          clear();
          return;
        }
        highlight(i);
        i += 1;
      }, 420);
      ring.addEventListener("mouseenter", function () { window.clearInterval(timer); i = nodes.length; }, { once: true });
    }
  }

  /* ---------------------------------------------------- printable checklists */
  $$(".sv-print").forEach(function (btn) {
    show(btn);
    btn.addEventListener("click", function () {
      var box = d.getElementById(btn.getAttribute("data-print"));
      if (!box) { return; }
      box.classList.add("sv-print-target");
      d.body.classList.add("sv-print-one");
      var done = function () {
        box.classList.remove("sv-print-target");
        d.body.classList.remove("sv-print-one");
      };
      window.addEventListener("afterprint", done, { once: true });
      window.print();
      window.setTimeout(done, 2000);
    });
  });

  /* ---------------------------------------------------- coverage calculator */
  var cov = $("#coverage");
  if (cov) {
    show(cov);
    var get = function (k) { return parseFloat($("[data-k='" + k + "']", cov).value); };
    var out = $(".out", cov);
    var species = $("[data-k='genome']", cov);
    var size = $("[data-k='size']", cov);
    var fmt = function (n) {
      if (n >= 1000) { return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + " Gb"; }
      return Math.round(n) + " Mb";
    };
    var run = function () {
      var mb = get("size");
      var depth = get("depth");
      var n = get("n");
      if (!(mb > 0) || !(depth > 0) || !(n > 0)) {
        out.textContent = "Enter a genome size, a target depth and a number of isolates.";
        return;
      }
      var per = mb * depth;
      out.textContent = "About " + fmt(per) + " of usable sequence per isolate, and about "
        + fmt(per * n) + " for " + n + " isolate" + (n === 1 ? "" : "s") + " in one run.";
    };
    species.addEventListener("change", function () { size.value = species.value; run(); });
    $$("input, select", cov).forEach(function (el) {
      el.addEventListener("input", run);
      el.addEventListener("change", run);
    });
    run();
  }

  /* ---------------------------------------------------- quality control check */
  var qc = $("#qc-check");
  if (qc) {
    show(qc);
    var list = $(".out", qc);
    var num = function (k) {
      var v = $("[data-k='" + k + "']", qc).value;
      return v === "" ? null : parseFloat(v);
    };
    var line = function (ok, text) {
      var li = d.createElement("li");
      li.className = ok ? "" : "bad";
      li.textContent = (ok ? "Within the quoted value: " : "Outside the quoted value: ") + text;
      list.appendChild(li);
    };
    var check = function () {
      list.innerHTML = "";
      var depth = num("depth");
      var contigs = num("contigs");
      var size = num("size");
      var exp = num("exp");
      var foreign = num("foreign");
      if (depth !== null) {
        line(depth >= 30, "depth " + depth + " times, against at least 30 times, 100 recommended.");
      }
      if (contigs !== null) {
        line(contigs < 500, contigs + " contigs, against fewer than 500.");
      }
      if (size !== null && exp !== null && exp > 0) {
        var off = Math.abs(size - exp) / exp * 100;
        line(off <= 20, "assembly size " + off.toFixed(1) + " per cent away from the expected size, against at most 20 per cent.");
      }
      if (foreign !== null) {
        line(foreign < 5, foreign + " per cent reads from another organism, against under 5 per cent.");
      }
      if (!list.children.length) {
        var li = d.createElement("li");
        li.textContent = "Enter at least one value.";
        list.appendChild(li);
      }
    };
    $$("input", qc).forEach(function (el) { el.addEventListener("input", check); });
    check();
  }

  /* ---------------------------------------------------- readiness self-check */
  var ready = $("#readiness");
  if (ready) {
    show(ready);
    var boxes = $$("input[type='checkbox']", ready);
    var msg = $(".out", ready);
    var tell = function () {
      var n = boxes.filter(function (b) { return b.checked; }).length;
      var text = n + " of " + boxes.length + " in place. ";
      if (n <= 3) {
        text += "Start with the scope: the written scenarios and the agreement of whoever will use the results.";
      } else if (n <= 6) {
        text += "A pilot with an external provider is the next sensible step.";
      } else if (n < boxes.length) {
        text += "Close the remaining points, then move to routine operation.";
      } else {
        text += "The ground is prepared. Fix the review date and the funding horizon.";
      }
      msg.textContent = text;
    };
    boxes.forEach(function (b) { b.addEventListener("change", tell); });
    tell();
  }

  /* ---------------------------------------------------- scheme finder */
  var finder = $("#scheme-finder");
  if (finder) {
    show(finder);
    var sel = $("select", finder);
    var link = $("a", finder);
    var res = $(".res", finder);
    var base = link.getAttribute("href").split("#")[0];
    sel.addEventListener("change", function () {
      if (!sel.value) {
        link.href = base;
        link.textContent = "Open the catalogue";
        res.textContent = "";
        return;
      }
      var name = sel.options[sel.selectedIndex].text;
      link.href = base + "#" + sel.value;
      link.textContent = "Show the schemes";
      res.textContent = "Opens the entry for " + name + " in the species catalogue.";
    });
    finder.addEventListener("submit", function (ev) {
      ev.preventDefault();
      window.location.href = link.getAttribute("href");
    });
  }

  /* ---------------------------------------------------- list filters */
  var filterList = function (box, items, match, noun) {
    var status = $("p", box);
    var apply = function () {
      var n = 0;
      items.forEach(function (li) {
        var ok = match(li);
        li.hidden = !ok;
        if (ok) { n += 1; }
      });
      status.textContent = n === items.length
        ? "Showing all " + items.length + " " + noun + "."
        : n + " of " + items.length + " " + noun + " shown.";
    };
    show(box);
    return apply;
  };

  var toolBox = $("#tool-filter");
  if (toolBox) {
    var tools = $$("#tool-list > li");
    var task = "";
    var use = "";
    var applyTools = filterList(toolBox, tools, function (li) {
      return (!task || li.getAttribute("data-step") === task) && (!use || li.getAttribute("data-use") === use);
    }, "tools");
    $$(".chips button", toolBox).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var k = btn.getAttribute("data-f");
        task = task === k ? "" : k;
        $$(".chips button", toolBox).forEach(function (b) {
          b.setAttribute("aria-pressed", b.getAttribute("data-f") === task ? "true" : "false");
        });
        applyTools();
      });
    });
    $("select", toolBox).addEventListener("change", function (ev) {
      use = ev.target.value;
      applyTools();
    });
    applyTools();
  }

  var contactBox = $("#contact-filter");
  if (contactBox) {
    var contacts = $$("#contact-list > li");
    var region = "";
    var sector = "";
    var applyContacts = filterList(contactBox, contacts, function (li) {
      return (!region || li.getAttribute("data-region") === region)
        && (!sector || li.getAttribute("data-sector").split(" ").indexOf(sector) > -1);
    }, "entries");
    $$("select", contactBox).forEach(function (s) {
      s.addEventListener("change", function () {
        if (s.getAttribute("data-k") === "region") { region = s.value; } else { sector = s.value; }
        applyContacts();
      });
    });
    applyContacts();
  }

  /* ---------------------------------------------------- search */
  var dialog = $("#sv-search");
  var searchBtn = $("[data-search]");
  if (dialog && searchBtn && typeof dialog.showModal === "function") {
    show(searchBtn);
    var input = $("input", dialog);
    var results = $("ul", dialog);
    var status = $(".st", dialog);
    var index = null;
    var loading = false;

    var load = function () {
      if (index || loading) { return; }
      loading = true;
      window.fetch("/assets/data/surveillance-search.json")
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (rows) {
          index = rows;
          loading = false;
          if (input.value) { search(); }
          status.textContent = "Search " + index.length + " entries: pages, species, tools, contacts and terms.";
        })
        .catch(function () {
          loading = false;
          status.textContent = "The search index could not be loaded. The pages are all reachable from the navigation.";
        });
    };

    var render = function (rows, q) {
      results.innerHTML = "";
      rows.forEach(function (row) {
        var li = d.createElement("li");
        var a = d.createElement("a");
        a.href = row[1];
        var kind = d.createElement("em");
        kind.textContent = row[2];
        var title = d.createElement("b");
        title.textContent = row[0];
        var sub = d.createElement("span");
        sub.textContent = row[3];
        a.appendChild(kind);
        a.appendChild(title);
        a.appendChild(sub);
        li.appendChild(a);
        results.appendChild(li);
      });
      status.textContent = rows.length
        ? rows.length + " result" + (rows.length === 1 ? "" : "s") + " for \u201c" + q + "\u201d."
        : "Nothing found for \u201c" + q + "\u201d. Try a species, a step or a term.";
    };

    var search = function () {
      var q = input.value.trim().toLowerCase();
      if (!index) { load(); return; }
      if (q.length < 2) {
        results.innerHTML = "";
        status.textContent = "Search " + index.length + " entries: pages, species, tools, contacts and terms.";
        return;
      }
      var words = q.split(/\s+/);
      var hits = [];
      index.forEach(function (row) {
        var hay = (row[0] + " " + row[2] + " " + row[3] + " " + row[4]).toLowerCase();
        var ok = words.every(function (w) { return hay.indexOf(w) > -1; });
        if (!ok) { return; }
        var title = row[0].toLowerCase();
        var score = title.indexOf(q) === 0 ? 0 : (title.indexOf(q) > -1 ? 1 : 2);
        hits.push([score, row]);
      });
      hits.sort(function (a, b) { return a[0] - b[0] || a[1][0].localeCompare(b[1][0]); });
      render(hits.slice(0, 40).map(function (h) { return h[1]; }), input.value.trim());
    };

    var open = function () {
      load();
      dialog.showModal();
      input.focus();
      input.select();
    };

    searchBtn.addEventListener("click", open);
    input.addEventListener("input", search);
    input.addEventListener("keydown", function (ev) {
      /* In a search field the browser's own Escape clears the text first, so
         close the dialog explicitly on the first press. */
      if (ev.key === "Escape") {
        ev.preventDefault();
        dialog.close();
        return;
      }
      if (ev.key === "Enter") {
        var first = $("li a", results);
        if (first) {
          ev.preventDefault();
          window.location.href = first.getAttribute("href");
        }
      }
    });
    d.addEventListener("keydown", function (ev) {
      if ((ev.key === "k" || ev.key === "K") && (ev.metaKey || ev.ctrlKey)) {
        ev.preventDefault();
        open();
      } else if (ev.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(d.activeElement.tagName) && !dialog.open) {
        ev.preventDefault();
        open();
      }
    });
    dialog.addEventListener("click", function (ev) {
      if (ev.target === dialog) { dialog.close(); }
    });
  }
}());
