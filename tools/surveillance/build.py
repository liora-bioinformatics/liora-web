#!/usr/bin/env python3
"""
Build the surveillance platform (surveillance/) from the texts in this folder.

    python3 tools/surveillance/build.py          write the pages
    python3 tools/surveillance/build.py --check  only report whether they are up to date

Reads   config.json      name, address, dates, navigation and the order of the ten steps
        refs.json        every source once; a page cites it as [@key]
        tools.json       the tools directory
        contacts.json    networks, authorities and reference laboratories
        glossary.json    terms
        pages/*.html     one text per page, "key: value" lines, then "===", then the body
        assets/data/species-catalogue.json   for the search and the scheme finder
Writes  surveillance/**.html, assets/data/surveillance-search.json and the platform's
        entries in sitemap.xml. In surveillance/overview.html and surveillance/species.html
        it replaces only what stands between "shell:" markers, the rest is edited by hand.

Short forms in the page texts
        [@key] or [@key,key]     citation, numbered per page; an unknown key stops the build
        {p:tools}                address of a platform page; an unknown page stops the build
        [[table A | B]] ... [[/table]]        one row per line, cells separated by " | "
        [[check id | Title]] ... [[/check]]   printable checklist, one item per line
        [[mistakes]] ... [[/mistakes]]        "Short title | explanation" per line
        [[include name]]         block made from the JSON files, see INCLUDES

To move the platform to its own domain, change "site" and "base" in config.json.
Standard library only.
"""

import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))


def load(name, folder=HERE):
    with open(os.path.join(folder, name), encoding="utf-8") as f:
        return json.load(f)


CFG = load("config.json")
REFS = load("refs.json")
TOOLS = load("tools.json")
CONTACTS = load("contacts.json")
GLOSSARY = load("glossary.json")
SPECIES = load("species-catalogue.json", os.path.join(ROOT, "assets", "data"))
BASE = CFG["base"]
STEPS = CFG["steps"]
HANDMADE = ("overview", "species")

esc = lambda s: html.escape(s, quote=True)
strip = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()


def fail(message):
    sys.exit("build.py: " + message)


# ---------------------------------------------------------------- addresses

def url(slug):
    """Address of a page: '' is the start page, 'guide' and 'guide/typing' are the guide."""
    name, _, anchor = slug.partition("#")
    if name not in PAGES and name not in HANDMADE:
        fail("unknown page {p:%s}" % slug)
    path = BASE + "/" + name + ("/" if name == "guide" else "")
    return path + ("#" + anchor if anchor else "")


def out_path(slug):
    name = {"": "index", "guide": "guide/index"}.get(slug, slug)
    return "surveillance/%s.html" % name


# ---------------------------------------------------------------- page texts

def read_pages():
    pages = {}
    folder = os.path.join(HERE, "pages")
    for file in sorted(os.listdir(folder)):
        with open(os.path.join(folder, file), encoding="utf-8") as f:
            head, _, body = f.read().partition("\n===\n")
        page = dict(re.split(r":\s*", line, maxsplit=1) for line in head.splitlines() if line.strip())
        page["body"] = body.strip()
        pages[page.get("slug", "")] = page
    return pages


def table(match):
    heads = [h.strip() for h in match.group(1).split(" | ")]
    rows = []
    for line in match.group(2).strip().splitlines():
        cells = [c.strip() for c in line.split(" | ")]
        if len(cells) != len(heads):
            fail("table row with %d instead of %d cells: %s" % (len(cells), len(heads), line[:70]))
        rows.append("<tr><th scope=\"row\">%s</th>%s</tr>" % (
            cells[0], "".join('<td data-l="%s">%s</td>' % (esc(strip(h)), c) for h, c in zip(heads[1:], cells[1:]))))
    return ('<div class="sv-scroll" tabindex="0" role="group" aria-label="Table, scrolls sideways if it does not fit">'
            '<table class="sv-table"><thead><tr>%s</tr></thead><tbody>\n%s\n</tbody></table></div>') % (
        "".join('<th scope="col">%s</th>' % h for h in heads), "\n".join(rows))


def checklist(match):
    ident, title = [x.strip() for x in match.group(1).split(" | ")]
    items = "\n".join('<li><label><input type="checkbox" /><span>%s</span></label></li>' % line.strip()
                      for line in match.group(2).strip().splitlines())
    return ('<section class="sv-check" id="%s"><div class="sv-check-head"><h3>%s</h3>'
            '<button type="button" class="sv-print" data-print="%s" hidden>Print</button></div>\n<ul>\n%s\n</ul></section>'
            % (ident, title, ident, items))


def mistakes(match):
    rows = [line.split(" | ", 1) for line in match.group(1).strip().splitlines()]
    return '<ul class="sv-mistakes">\n%s\n</ul>' % "\n".join(
        "<li><strong>%s</strong><span>%s</span></li>" % (a.strip(), b.strip()) for a, b in rows)


def expand(text, slug):
    """Turn the short forms into HTML and return it with the list of cited sources."""
    text = re.sub(r"\[\[include ([\w-]+)\]\]", lambda m: INCLUDES[m.group(1)](), text)
    text = re.sub(r"\[\[table (.+?)\]\]\n(.*?)\[\[/table\]\]", table, text, flags=re.S)
    text = re.sub(r"\[\[check (.+?)\]\]\n(.*?)\[\[/check\]\]", checklist, text, flags=re.S)
    text = re.sub(r"\[\[mistakes\]\]\n(.*?)\[\[/mistakes\]\]", mistakes, text, flags=re.S)
    text = re.sub(r"\{p:([^}]*)\}", lambda m: url(m.group(1)), text)
    cited = []

    def cite(match):
        links = []
        for key in match.group(1).split(","):
            key = key.strip()
            if key not in REFS:
                fail("%s cites unknown source %s" % (slug or "start page", key))
            if key not in cited:
                cited.append(key)
            n = cited.index(key) + 1
            links.append('<a href="#ref-%d" aria-label="Reference %d">%d</a>' % (n, n, n))
        return '<sup class="sv-c">%s</sup>' % ",".join(links)

    text = re.sub(r"\[@([^\]]+)\]", cite, text)
    if "[[" in text:
        fail("%s: short form not closed near %s" % (slug, text[text.index("[["):][:60]))
    return external(text), cited


def external(text):
    return re.sub(r'<a href="(https?://[^"]+)"(?![^>]*target=)', r'<a href="\1" target="_blank" rel="noopener"', text)


def references(cited):
    if not cited:
        return ""
    items = "\n".join('<li id="ref-%d">%s.</li>' % (i + 1, REFS[k].rstrip(".")) for i, k in enumerate(cited))
    return ('<section class="sv-refs" id="references"><h2>Sources</h2>\n<ol>\n%s\n</ol>\n'
            '<p>Web pages read on %s.</p></section>' % (external(items), CFG["checked"]))


# ---------------------------------------------------------------- blocks from the JSON files

def step_cards():
    return '<ol class="sv-path">\n%s\n</ol>' % "\n".join(
        '<li><a href="%s"><span class="n" aria-hidden="true">%d</span><span class="b"><strong>%s</strong><span>%s</span></span></a></li>'
        % (url("guide/" + s["slug"]), i + 1, s["title"], s["short"]) for i, s in enumerate(STEPS))


def step_ring():
    """The ten steps as a ring. Coordinates are fixed here so that the drawing works without script."""
    import math
    nodes, colours = [], []
    for i, s in enumerate(STEPS):
        a = math.radians(-90 + i * 36)
        x, y = 200 + 158 * math.cos(a), 200 + 158 * math.sin(a)
        nodes.append('<a href="%s" data-i="%d" aria-label="Step %d: %s"><circle cx="%.1f" cy="%.1f" r="25"/>'
                     '<text x="%.1f" y="%.1f">%d</text></a>' % (url("guide/" + s["slug"]), i, i + 1, esc(s["title"]), x, y, x, y + 7, i + 1))
    labels = "".join('<div data-i="%d"><b>%s</b><span>%s</span></div>' % (i, s["title"], s["short"]) for i, s in enumerate(STEPS))
    return ('<div class="sv-ring" id="sv-ring"><svg viewBox="0 0 400 400" role="group" aria-label="The ten steps of surveillance">'
            '<circle class="track" cx="200" cy="200" r="158"/><circle class="run" cx="200" cy="200" r="158" pathLength="100" transform="rotate(-90 200 200)"/>'
            '%s</svg><div class="sv-ring-mid" aria-hidden="true"><div class="on" data-i="x"><b>Ten steps</b>'
            '<span>and what you learn shapes the next question</span></div>%s</div></div>' % ("".join(nodes), labels))


def tool_cards():
    out = []
    for t in TOOLS["tools"]:
        out.append(
            '<li data-step="%s" data-use="%s"><h3><a href="%s">%s</a></h3><p>%s</p>'
            '<dl><div><dt>Use</dt><dd>%s</dd></div><div><dt>Licence</dt><dd>%s</dd></div></dl></li>'
            % (t["task"], t["use"], esc(t["url"]), t["name"], t["what"], TOOLS["uses"][t["use"]], t["licence"]))
    tasks = "".join('<button type="button" data-f="%s" aria-pressed="false">%s</button>' % (k, v) for k, v in TOOLS["tasks"].items())
    uses = "".join('<option value="%s">%s</option>' % (k, v) for k, v in TOOLS["uses"].items())
    return ('<div class="sv-filter" id="tool-filter" hidden><div class="chips" role="group" aria-label="Task">%s</div>'
            '<label><span>How you use it</span><select><option value="">Any</option>%s</select></label>'
            '<p role="status" aria-live="polite"></p></div>\n<ul class="sv-tools" id="tool-list">\n%s\n</ul>' % (tasks, uses, "\n".join(out)))


def contact_cards():
    out = []
    for c in CONTACTS["entries"]:
        out.append(
            '<li data-region="%s" data-sector="%s"><p class="t">%s &middot; %s</p><h3><a href="%s">%s</a></h3><p>%s</p></li>'
            % (c["region"], " ".join(c["sectors"]), CONTACTS["regions"][c["region"]],
               " and ".join(CONTACTS["sectors"][s].lower() for s in c["sectors"]).capitalize(), esc(c["url"]), c["name"], c["what"]))
    regions = "".join('<option value="%s">%s</option>' % kv for kv in CONTACTS["regions"].items())
    sectors = "".join('<option value="%s">%s</option>' % kv for kv in CONTACTS["sectors"].items())
    return ('<div class="sv-filter" id="contact-filter" hidden><label><span>Region</span><select data-k="region"><option value="">All regions</option>%s</select></label>'
            '<label><span>Sector</span><select data-k="sector"><option value="">All sectors</option>%s</select></label>'
            '<p role="status" aria-live="polite"></p></div>\n<ul class="sv-contacts" id="contact-list">\n%s\n</ul>' % (regions, sectors, "\n".join(out)))


def glossary():
    rows = sorted(GLOSSARY, key=lambda g: g["term"].lower())
    letters = sorted({g["term"][0].upper() for g in rows})
    nav = "".join('<a href="#g-%s">%s</a>' % (x.lower(), x) for x in letters)
    out = ['<nav class="sv-az" aria-label="Letters">%s</nav>' % nav]
    for x in letters:
        out.append('<section class="sv-gl" id="g-%s"><h2>%s</h2><dl>%s</dl></section>' % (x.lower(), x, "".join(
            '<div id="%s"><dt>%s</dt><dd>%s</dd></div>' % (term_id(g["term"]), g["term"], g["text"])
            for g in rows if g["term"][0].upper() == x)))
    return "\n".join(out)


def term_id(term):
    return "t-" + re.sub(r"[^a-z0-9]+", "-", strip(term).lower()).strip("-")


def scheme_finder():
    options = "".join('<option value="%s">%s</option>' % (esc(s["id"]), esc(s["name"])) for s in SPECIES["species"])
    return ('<form class="sv-find" id="scheme-finder" hidden><label for="sf-s">Species or genus, %d entries</label>'
            '<div><select id="sf-s"><option value="">Choose a species</option>%s</select>'
            '<a class="btn btn-primary" href="%s">Open the catalogue</a></div><div class="res" aria-live="polite"></div></form>'
            % (len(SPECIES["species"]), options, url("species")))


INCLUDES = {
    "steps": step_cards, "ring": step_ring, "tools": tool_cards, "contacts": contact_cards,
    "glossary": glossary, "scheme-finder": scheme_finder,
    "n-species": lambda: str(sum(not s["name"].endswith("spp.") for s in SPECIES["species"])),
    "n-entries": lambda: str(len(SPECIES["species"])),
    "n-tools": lambda: str(len(TOOLS["tools"])),
    "n-terms": lambda: str(len(GLOSSARY)),
}


# ---------------------------------------------------------------- the shell around every page

ICON_SEARCH = ('<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" '
               'stroke="currentColor" stroke-width="2"/><path d="M13 13l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>')
MARK = ('<svg class="mark" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#0b2545"/>'
        '<path d="M12 27L19 18L29 13M19 18L27 28" stroke="#7fd3a4" stroke-width="2" fill="none"/><circle cx="12" cy="27" r="3.6" fill="#7fb2e8"/>'
        '<circle cx="19" cy="18" r="4.6" fill="#7fd3a4"/><circle cx="29" cy="13" r="3.2" fill="#fff"/><circle cx="27" cy="28" r="3.2" fill="#f0a06b"/></svg>')


def shell_header(slug):
    top = slug.split("/")[0]
    items = "\n".join('          <li><a href="%s"%s>%s</a></li>' % (
        url(s), ' aria-current="%s"' % ("page" if s == slug else "true") if s == top else "", label) for s, label in CFG["nav"])
    return """
  <a class="sv-skip" href="#main">Skip to content</a>
  <header class="sv-header">
    <div class="sv-bar">
      <a class="sv-brand" href="%s">%s<span><b>%s</b><small>by Liora Bioinformatics</small></span></a>
      <nav aria-label="Platform">
        <ul class="sv-nav" id="sv-nav">
%s
        </ul>
      </nav>
      <button type="button" class="sv-search-btn" data-search hidden>%s<span>Search</span></button>
      <button type="button" class="sv-burger" aria-label="Menu" aria-expanded="false" aria-controls="sv-nav"><span></span><span></span><span></span></button>
    </div>
  </header>
""" % (url(""), MARK, CFG["name"], items, ICON_SEARCH)


def shell_footer(slug):
    guide = "".join('<li><a href="%s">%d. %s</a></li>' % (url("guide/" + s["slug"]), i + 1, s["title"]) for i, s in enumerate(STEPS))
    link = lambda s, label: '<li><a href="%s">%s</a></li>' % (url(s), label)
    return """
  <footer class="sv-footer">
    <div class="sv-wrap">
      <div class="sv-foot">
        <div class="who">
          <p class="nm">%s</p>
          <p>A free reference for everyone who tracks bacterial infections. Operated by <a href="/">Liora Bioinformatics</a>, the maker of the analysis software <a href="/phylotrace">PhyloTrace</a>.</p>
          <p><a href="%s">Report an error or suggest a source</a></p>
        </div>
        <div><h2>Guide</h2><ul class="two">%s</ul></div>
        <div><h2>Look up</h2><ul>%s</ul></div>
        <div><h2>Platform</h2><ul>%s<li><a href="/privacy">Privacy policy</a></li><li><a href="/impressum">Impressum</a></li></ul></div>
      </div>
      <p class="legal">General information, not medical or legal advice. National rules and your reference laboratory take precedence.</p>
    </div>
  </footer>
  <dialog class="sv-dialog" id="sv-search" aria-label="Search the platform">
    <form method="dialog" class="top"><label class="sv-sr" for="sv-q">Search the platform</label>
      <input id="sv-q" type="search" autocomplete="off" spellcheck="false" placeholder="Species, step, tool or term" />
      <button type="submit" aria-label="Close search">Close</button></form>
    <p class="st" role="status" aria-live="polite"></p>
    <ul></ul>
  </dialog>
""" % (CFG["name"], CFG["report"], guide,
       link("overview", "Overview") + link("species", "Species catalogue") + link("tools", "Tools") + link("contacts", "Contacts")
       + link("glossary", "Glossary"),
       link("start", "Set up a programme") + link("learn", "Learn") + link("about", "About and editorial policy"))


def head(slug, page):
    title = "%s | %s" % (page["title"], CFG["name"]) if slug else page["title"]
    full = CFG["site"] + url(slug)
    d = esc(page["description"])
    return """<!DOCTYPE html>
<html lang="en">

<!-- Written by tools/surveillance/build.py. Edit tools/surveillance/, not this file. -->
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'self'; object-src 'none'; frame-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self';" />
  <title>%s</title>
  <meta name="description" content="%s" />
  <link rel="icon" href="/assets/img/surveillance-icon.svg" type="image/svg+xml" />
  <link rel="canonical" href="%s" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="%s" />
  <meta property="og:url" content="%s" />
  <meta property="og:title" content="%s" />
  <meta property="og:description" content="%s" />
  <meta property="og:image" content="%s/assets/img/home-share.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="stylesheet" href="/assets/css/styles.css" />
  <link rel="stylesheet" href="/assets/css/surveillance.css" />
</head>
""" % (esc(title), d, full, CFG["name"], full, esc(page["title"]), d, CFG["site"])


def related(page):
    slugs = [s.strip() for s in page.get("related", "").split(",") if s.strip()]
    if not slugs:
        return ""
    cards = []
    for s in slugs:
        name = s.partition("#")[0]
        info = CFG["handmade"][name] if name in HANDMADE else PAGES[name]
        cards.append('<li><a href="%s"><strong>%s</strong><span>%s</span></a></li>' % (url(s), info["title"], info["teaser"]))
    return '<section class="sv-related"><h2>Continue with</h2><ul>%s</ul></section>' % "".join(cards)


def meta_line():
    return ('<p class="sv-meta"><span>Sources checked: %s</span><span>Expert review: %s</span>'
            '<a href="%s">How we work</a></p>' % (CFG["checked"], CFG["review"], url("about")))


def crumbs(slug, page):
    parts = [("", "Home")]
    if slug.startswith("guide/"):
        parts.append(("guide", "Guide"))
    return '<nav class="sv-crumbs" aria-label="Breadcrumb"><ol>%s<li aria-current="page">%s</li></ol></nav>' % (
        "".join('<li><a href="%s">%s</a></li>' % (url(s), t) for s, t in parts), page.get("crumb", page["title"]))


def render(slug, page):
    body, cited = expand(page["body"], slug)
    lead, lead_cited = expand(page["lead"], slug)
    if lead_cited:
        fail("cite in the text, not in the lead: " + slug)
    refs, more = references(cited), related(page)
    step = next((i for i, s in enumerate(STEPS) if "guide/" + s["slug"] == slug), None)
    if slug == "":
        main = body + ('<div class="sv-wrap">%s</div>' % refs if refs else "")
    elif step is None:
        main = """
  <div class="sv-top"><div class="sv-wrap">%s
    <h1>%s</h1><p class="lead">%s</p></div></div>
  <div class="sv-wrap sv-page">
%s
%s%s%s
  </div>""" % (crumbs(slug, page), page["title"], lead, body, more, refs, meta_line())
    else:
        links = "".join('<li><a href="%s"%s><i>%d</i>%s</a></li>' % (
            url("guide/" + s["slug"]), ' aria-current="page"' if i == step else "", i + 1, s["title"]) for i, s in enumerate(STEPS))
        prev = STEPS[step - 1] if step else None
        nxt = STEPS[step + 1] if step + 1 < len(STEPS) else None
        pager = '<nav class="sv-pager" aria-label="Previous and next step">%s%s</nav>' % (
            '<a class="p" href="%s"><small>Step %d</small>%s</a>' % (url("guide/" + prev["slug"]), step, prev["title"]) if prev else "",
            '<a class="x" href="%s"><small>Step %d</small>%s</a>' % (url("guide/" + nxt["slug"]), step + 2, nxt["title"]) if nxt
            else '<a class="x" href="%s"><small>Back to step 1</small>%s</a>' % (url("guide/" + STEPS[0]["slug"]), STEPS[0]["title"]))
        main = """
  <div class="sv-top"><div class="sv-wrap">%s
    <p class="sv-stepno">Step %d of %d</p>
    <h1>%s</h1><p class="lead">%s</p>
    <dl class="sv-who"><div><dt>Usually done by</dt><dd>%s</dd></div><div><dt>You end up with</dt><dd>%s</dd></div></dl></div></div>
  <div class="sv-wrap sv-step">
    <nav class="sv-side" aria-label="Steps"><ol>%s</ol></nav>
    <details class="sv-side-m"><summary>All ten steps</summary><ol>%s</ol></details>
    <article>
%s
%s
%s%s%s
    </article>
  </div>""" % (crumbs(slug, page), step + 1, len(STEPS), page["title"], lead, page["who"], page["result"],
               links, links, body, pager, more, refs, meta_line())
    return "%s\n<body class=\"sv sv-nojs\">%s\n<main id=\"main\" tabindex=\"-1\">%s\n</main>\n%s\n  <script src=\"/assets/js/surveillance.js\"></script>\n</body>\n\n</html>\n" % (
        head(slug, page), shell_header(slug), main, shell_footer(slug)), body


# ---------------------------------------------------------------- search and sitemap

def search_index(bodies):
    rows = []
    for slug, page in PAGES.items():
        kind = "Guide" if slug.startswith("guide") else "Page"
        heads = " ".join(strip(h) for h in re.findall(r"<h[23][^>]*>(.*?)</h[23]>", bodies[slug], re.S)) if slug not in ("tools", "contacts", "glossary") else ""
        rows.append([page["title"] if slug else CFG["name"], url(slug), kind, page["teaser"], (page.get("keywords", "") + " " + heads).strip()])
    for slug, info in CFG["handmade"].items():
        rows.append([info["title"], url(slug), "Page", info["teaser"], info["keywords"]])
    for s in SPECIES["species"]:
        types = sorted({x["type"] for x in s["schemes"]}, key=["cgMLST", "wgMLST", "MLST"].index)
        rows.append([s["name"], url("species") + "#" + s["id"], "Species", "Schemes: " + ", ".join(types), " ".join(s.get("aka", []) + s.get("covers", []))])
    for t in TOOLS["tools"]:
        rows.append([strip(t["name"]), url("tools") + "#tool-list", "Tool", strip(t["what"]), ""])
    for c in CONTACTS["entries"]:
        rows.append([strip(c["name"]), url("contacts") + "#contact-list", "Contact", strip(c["what"]), CONTACTS["regions"][c["region"]]])
    for g in GLOSSARY:
        rows.append([strip(g["term"]), url("glossary") + "#" + term_id(g["term"]), "Term", strip(expand(g["text"], "glossary")[0]), ""])
    return json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n"


def sitemap(old):
    old = re.sub(r"\s*<url>\s*<loc>[^<]*%s(/[^<]*)?</loc>.*?</url>" % re.escape(BASE), "", old, flags=re.S)
    new = "".join("\n  <url>\n    <loc>%s%s</loc>\n    <priority>%s</priority>\n  </url>" % (CFG["site"], url(s), "0.9" if not s else "0.8")
                  for s in sorted(list(PAGES) + list(HANDMADE)))
    return old.replace("\n</urlset>", new + "\n</urlset>")


def fill(text, marker, content):
    text, n = re.subn(r"(<!-- shell:%s -->).*?(<!-- /shell -->)" % marker, lambda m: m.group(1) + content + m.group(2), text, flags=re.S)
    if n != 1:
        fail("marker shell:%s missing" % marker)
    return text


def main():
    files, bodies = {}, {}
    for slug, page in PAGES.items():
        files[out_path(slug)], bodies[slug] = render(slug, page)
    for slug in HANDMADE:
        with open(os.path.join(ROOT, out_path(slug)), encoding="utf-8") as f:
            text = f.read()
        text = fill(text, "header", shell_header(slug))
        files[out_path(slug)] = fill(text, "footer", shell_footer(slug))
    files["assets/data/surveillance-search.json"] = search_index(bodies)
    with open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8") as f:
        files["sitemap.xml"] = sitemap(f.read())

    stale = []
    for path, text in files.items():
        full = os.path.join(ROOT, path)
        if not os.path.exists(full) or open(full, encoding="utf-8").read() != text:
            stale.append(path)
            if "--check" not in sys.argv:
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "w", encoding="utf-8") as f:
                    f.write(text)
    print("%d files, %s: %s" % (len(files), "out of date" if "--check" in sys.argv else "written", ", ".join(stale) or "none"))
    if stale and "--check" in sys.argv:
        sys.exit(1)


if __name__ == "__main__":
    PAGES = read_pages()
    main()
