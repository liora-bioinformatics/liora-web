/* Species catalogue: search, filters and the detail view. The species cards are static HTML, so the
   list also works without this script. Details come from /assets/data/species-catalogue.json. */
(function () {
  "use strict";

  var PAGE_SIZE = 30;
  var $ = function (id) { return document.getElementById(id); };
  var input = $("sc-q"), list = $("sc-list"), dialog = $("sc-dialog"), detail = $("sc-detail");
  var cards = Array.prototype.map.call($("sc-grid").children, function (li, index) {
    var a = li.firstElementChild;
    return {
      li: li,
      index: index,
      n: Number(li.dataset.n),
      id: a.getAttribute("href").slice(1),
      label: li.querySelector(".sc-name").innerHTML,
      text: li.querySelector(".sc-name").textContent,
      search: li.dataset.name,
      types: li.dataset.types.split(" "),
      dbs: li.dataset.dbs.split(" "),
      amr: li.hasAttribute("data-amr")
    };
  });
  var sorted = cards, wanted = [], showAll = false, active = -1, options = [];

  /* Element with text or child nodes. Text is never parsed as HTML. */
  function el(tag, cls, content) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    [].concat(content === undefined ? [] : content).forEach(function (c) { node.append(c); });
    return node;
  }
  function link(url, text) {
    var a = el("a", "", text);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  }

  /* ---- Search and filters ---- */
  /* Every word must start a word of the name, so "k pneu" finds Klebsiella pneumoniae. */
  function matches(card, query) {
    var words = card.search.split(/[\s.()]+/);
    return query.toLowerCase().split(/[\s.]+/).filter(Boolean).every(function (part) {
      return words.some(function (w) { return w.indexOf(part) === 0; });
    });
  }

  /* Cards are written in A-Z order; "Most schemes" puts the best covered species first. */
  function sort() {
    var order = cards.slice();
    if ($("sc-sort").value === "schemes") order.sort(function (a, b) { return b.n - a.n || a.index - b.index; });
    order.forEach(function (c) { $("sc-grid").append(c.li); });
    sorted = order;
  }

  function render() {
    var db = $("sc-db").value, query = input.value.trim(), hits = 0;
    sorted.forEach(function (c) {
      var ok = matches(c, query) && (!db || c.dbs.indexOf(db) > -1) && wanted.every(function (t) {
        return t === "amr" ? c.amr : c.types.indexOf(t) > -1;
      });
      if (ok) hits++;
      c.li.hidden = !ok || (!showAll && hits > PAGE_SIZE);
    });
    var shown = showAll ? hits : Math.min(hits, PAGE_SIZE);
    $("sc-count").textContent = shown < hits ? shown + " of " + hits + " entries" : hits + (hits === 1 ? " entry" : " entries");
    $("sc-more").hidden = shown === hits;
    $("sc-more").textContent = "Show all " + hits + " entries";
    $("sc-empty").hidden = hits > 0;
    $("sc-reset").hidden = !(db || query || wanted.length);
    $("sc-clear").hidden = !query;
  }

  function closeList() {
    list.hidden = true;
    active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function openList(all) {
    var query = all ? "" : input.value.trim();
    options = cards.filter(function (c) { return matches(c, query); });
    list.textContent = "";
    options.forEach(function (c, i) {
      var li = el("li");
      li.id = "sc-o" + i;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.innerHTML = c.label; // copied from this page's own markup
      list.append(li);
    });
    active = -1;
    input.removeAttribute("aria-activedescendant");
    list.hidden = !options.length;
    list.scrollTop = 0;
    input.setAttribute("aria-expanded", String(!list.hidden));
  }

  function move(step) {
    if (list.hidden) openList();
    if (!options.length) return;
    if (active > -1) list.children[active].setAttribute("aria-selected", "false");
    active = active < 0 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length;
    var li = list.children[active];
    li.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", li.id);
    if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop;
    else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
    }
  }

  function choose(i) {
    var card = options[i];
    input.value = card.text;
    closeList();
    showAll = false;
    render();
    location.hash = card.id;
  }

  input.addEventListener("input", function () { showAll = false; render(); if (input.value.trim()) openList(); else closeList(); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Escape") closeList();
    else if (e.key === "Enter") {
      if (!list.hidden && (active > -1 || options.length === 1)) choose(Math.max(active, 0));
      else { closeList(); $("catalogue").scrollIntoView(); }
    }
  });
  input.addEventListener("blur", closeList);
  // mousedown would move the focus away and close the list before the click arrives.
  list.addEventListener("mousedown", function (e) { e.preventDefault(); });
  list.addEventListener("click", function (e) {
    var li = e.target.closest("li");
    if (li) choose(Array.prototype.indexOf.call(list.children, li));
  });
  $("sc-open").addEventListener("mousedown", function (e) { e.preventDefault(); });
  $("sc-open").addEventListener("click", function () {
    if (!list.hidden) { closeList(); return; }
    input.focus();
    openList(true);
  });
  $("sc-clear").addEventListener("click", function () { input.value = ""; closeList(); render(); input.focus(); });

  document.querySelectorAll(".sc-types button").forEach(function (b) {
    b.addEventListener("click", function () {
      var on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", String(on));
      wanted = wanted.filter(function (t) { return t !== b.dataset.type; });
      if (on) wanted.push(b.dataset.type);
      showAll = false;
      render();
    });
  });
  $("sc-db").addEventListener("change", function () { showAll = false; render(); });
  $("sc-sort").addEventListener("change", function () { sort(); showAll = false; render(); });
  $("sc-reset").addEventListener("click", function () {
    input.value = "";
    $("sc-db").value = "";
    wanted = [];
    showAll = false;
    document.querySelectorAll(".sc-types button").forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
    render();
    input.focus({ preventScroll: true });
  });
  $("sc-more").addEventListener("click", function () {
    showAll = true;
    render();
    var next = sorted.filter(function (c) { return !c.li.hidden; })[PAGE_SIZE];
    if (next) next.li.firstElementChild.focus({ preventScroll: true });
  });

  /* ---- Detail view, one address per species (#klebsiella-pneumoniae) ---- */
  var data = null;
  function load() {
    if (!data) {
      data = fetch("/assets/data/species-catalogue.json").then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      });
      data.catch(function () { data = null; }); // allow another try
    }
    return data;
  }

  function schemeList(schemes, providers) {
    var box = el("div", "sc-schemes");
    ["cgMLST", "wgMLST", "MLST"].forEach(function (type) {
      var rows = schemes.filter(function (s) { return s.type === type; });
      if (!rows.length) return;
      box.append(el("h4", "", el("span", "sc-b sc-b-" + type.toLowerCase(), type)));
      box.append(el("ul", "", rows.map(function (s) {
        var a = link(s.url, [el("strong", "", providers[s.db]), el("span", "", s.name)]);
        return el("li", "", a);
      })));
    });
    return box;
  }

  function amrBlock(sp) {
    var box = el("section", "", el("h3", "", "Resistance screening"));
    if (sp.fungus) {
      box.append(el("p", "", "This species is a yeast. AMRFinderPlus is made for bacteria and does not cover it."));
      return box;
    }
    var amr = sp.amr, names = { a: "acquired resistance", m: "resistance mutations", v: "virulence", s: "stress response" };
    var ul = el("ul", "sc-amr");
    var mutations = amr.option
      ? el("li", "yes", [el("strong", "", "Point mutations: "), "covered by the AMRFinderPlus organism option ",
        el("code", "", amr.option), amr.partly ? ". NCBI notes that this curation is not complete." : "."])
      : el("li", "no", [el("strong", "", "Point mutations: "), "no organism option in AMRFinderPlus."]);
    ul.append(mutations);
    var curated = amr.curated.split("").map(function (k) { return names[k]; });
    ul.append(curated.length
      ? el("li", "yes", [el("strong", "", "Good coverage according to NCBI: "), curated.join(", ") + "."])
      : el("li", "no", [el("strong", "", "Acquired genes: "),
        "can be screened, but NCBI does not list this entry among its curated organisms. Read an empty result with care."]));
    if (amr.option && !amr.app) {
      ul.append(el("li", "no", "PhyloTrace currently screens this species for acquired genes only."));
    }
    box.append(ul);
    return box;
  }

  function show(sp, providers) {
    var card = cards.filter(function (c) { return c.id === sp.id; })[0];
    $("sc-d-name").innerHTML = card.label; // copied from this page's own markup
    detail.textContent = "";
    var facts = [];
    if (sp.aka) facts.push(el("span", "", ["Also listed as ", el("i", "", sp.aka.join(", "))]));
    if (sp.covers) facts.push(el("span", "", ["Includes ", el("i", "", sp.covers.join(", "))]));
    if (sp.family) facts.push(el("span", "", "Family " + sp.family));
    if (sp.taxid) facts.push(link("https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=" + sp.taxid, "NCBI Taxonomy " + sp.taxid));
    if (facts.length) detail.append(el("p", "sc-facts", facts));
    if (sp.img) {
      var img = el("img");
      img.src = "/assets/img/species/" + sp.img.file;
      img.width = sp.img.w;
      img.height = sp.img.h;
      img.alt = sp.img.caption || "Picture of " + sp.name;
      var licence = sp.img.license_url ? link(sp.img.license_url, sp.img.license) : sp.img.license;
      detail.append(el("figure", "", [img, el("figcaption", "", [
        (sp.img.caption ? sp.img.caption + ". " : "") + "Image: " + sp.img.author + ", ", licence, ", ",
        link(sp.img.source, "source"), ", resized"])]));
    }

    var schemes = el("section", "", el("h3", "", "Typing schemes"));
    schemes.append(schemeList(sp.schemes, providers));
    detail.append(schemes);
    if (sp.genusWide) {
      detail.append(el("section", "", [el("h3", "", "Schemes for the whole genus"),
        el("p", "sc-hint", "Not specific to this species. Check with the provider whether it is covered."),
        schemeList(sp.genusWide, providers)]));
    }
    detail.append(amrBlock(sp));
    var terms = el("p", "sc-hint", "Links open the provider’s website. ");
    var a = el("a", "", "Compare the terms of use");
    a.href = "#databases";
    terms.append(a, " before you download a scheme.");
    detail.append(terms);
    if (!dialog.open) dialog.showModal();
    detail.scrollTop = 0;
  }

  function route() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (!cards.some(function (c) { return c.id === id; })) {
      if (dialog.open) dialog.close();
      return;
    }
    load().then(function (d) {
      if (location.hash.slice(1) !== id) return; // another one was opened meanwhile
      show(d.species.filter(function (s) { return s.id === id; })[0], d.providers);
    }).catch(function () {
      detail.textContent = "";
      $("sc-d-name").textContent = "Details could not be loaded";
      detail.append(el("p", "", "Please check your connection and try again."));
      if (!dialog.open) dialog.showModal();
    });
  }

  dialog.addEventListener("close", function () {
    // Drop the species from the address without jumping to the top or adding a history entry.
    if (cards.some(function (c) { return "#" + c.id === location.hash; })) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  });
  $("sc-close").addEventListener("click", function () { dialog.close(); });
  dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
  window.addEventListener("hashchange", route);

  $("sc-combo").hidden = false;
  $("sc-tools").hidden = false;
  sort();
  render();
  route();
})();
