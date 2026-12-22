#!/usr/bin/env python3
"""
Build the species catalogue (surveillance/species.html) from the PhyloTrace repository.

    python3 tools/build-species-catalogue.py ../PhyloTrace

Reads   app/logic/data/scheme_index.csv        published typing schemes
        app/logic/data/species_metadata.json   taxonomy and picture credits
        app/logic/amr.R                        organisms PhyloTrace screens for point mutations
        app/static/species/*.png               pictures
Writes  assets/data/species-catalogue.json     details shown when a species is opened
        assets/img/species/*.webp              pictures cleared for the website
        surveillance/species.html              the parts between the "build:" markers

What is published on purpose is less than what the app holds:
  * No locus counts, alleles, profiles or isolate data. The permissions PubMLST and
    Institut Pasteur gave cover the app's scheme listing, and cgMLST.org and EnteroBase
    restrict commercial reuse, so the page names a scheme and links to its provider.
  * No species descriptions: the ones in species_metadata.json carry no source.
  * Only pictures listed in tools/species-images.json, i.e. whose licence was checked
    at the original file page.

Needs Pillow for the pictures.
"""

import csv
import html
import json
import os
import re
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "surveillance", "species.html")
DATA = os.path.join(ROOT, "assets", "data", "species-catalogue.json")
IMG_DIR = os.path.join(ROOT, "assets", "img", "species")
CLEARED = os.path.join(ROOT, "tools", "species-images.json")

TYPES = ["cgMLST", "wgMLST", "MLST"]
PROVIDERS = {
    "cgmlst_org": "cgMLST.org",
    "pubmlst": "PubMLST",
    "pasteur": "Institut Pasteur",
    "enterobase": "EnteroBase",
    "chewie_ns": "Chewie-NS",
}

# Schemes whose own name is narrower than the genus they are filed under.
NARROWER = {("pasteur", "Bordetella cgMLST_pertussis"): ["Bordetella pertussis"]}

# Names the listing leaves out.
DISPLAY = {"Liberibacter solanacearum": "Candidatus Liberibacter solanacearum"}
EXTRA_AKA = {
    "Candidozyma auris": ["Candida auris"],
    "Clostridioides difficile": ["Clostridium difficile"],
    "Streptococcus zooepidemicus": ["Streptococcus equi subsp. zooepidemicus"],
    "Mycobacteroides abscessus": ["Mycobacterium abscessus"],
}
# Included in the entry's databases and organism option, but not another name for it.
COVERS = {"Escherichia coli": ["Shigella"], "Escherichia spp.": ["Shigella"]}
FUNGI = {"Candidozyma"}

# AMRFinderPlus, read from NCBI's documentation on 2026-12-22 (public domain):
#   https://github.com/ncbi/amr/wiki/Running-AMRFinderPlus   (--organism table)
#   https://github.com/ncbi/amr/wiki/Curated-organisms       (curated coverage)
# Organism option -> species it is documented for. "Genus *" covers the whole genus.
ORGANISM_OPTIONS = {
    "Acinetobacter_baumannii": ["Acinetobacter baumannii"],
    "Bordetella_pertussis": ["Bordetella pertussis"],
    "Burkholderia_cepacia": ["Burkholderia cepacia"],
    "Burkholderia_mallei": ["Burkholderia mallei"],
    "Burkholderia_pseudomallei": ["Burkholderia pseudomallei"],
    "Campylobacter": ["Campylobacter coli", "Campylobacter jejuni"],
    "Citrobacter_freundii": ["Citrobacter freundii"],
    "Clostridioides_difficile": ["Clostridioides difficile"],
    "Corynebacterium_diphtheriae": ["Corynebacterium diphtheriae"],
    "Enterobacter_asburiae": ["Enterobacter asburiae"],
    "Enterobacter_cloacae": ["Enterobacter cloacae"],
    "Enterococcus_faecalis": ["Enterococcus faecalis"],
    "Enterococcus_faecium": ["Enterococcus faecium", "Enterococcus hirae"],
    "Escherichia": ["Escherichia *"],
    "Haemophilus_influenzae": ["Haemophilus influenzae"],
    "Helicobacter_pylori": ["Helicobacter pylori"],
    "Klebsiella_oxytoca": ["Klebsiella oxytoca"],
    "Klebsiella_pneumoniae": ["Klebsiella pneumoniae", "Klebsiella variicola",
                              "Klebsiella quasipneumoniae", "Klebsiella aerogenes"],
    "Neisseria_gonorrhoeae": ["Neisseria gonorrhoeae"],
    "Neisseria_meningitidis": ["Neisseria meningitidis"],
    "Pseudomonas_aeruginosa": ["Pseudomonas aeruginosa"],
    "Salmonella": ["Salmonella *"],
    "Serratia_marcescens": ["Serratia marcescens"],
    "Staphylococcus_aureus": ["Staphylococcus aureus"],
    "Staphylococcus_epidermidis": ["Staphylococcus epidermidis"],
    "Staphylococcus_pseudintermedius": ["Staphylococcus pseudintermedius"],
    "Streptococcus_agalactiae": ["Streptococcus agalactiae"],
    "Streptococcus_pneumoniae": ["Streptococcus pneumoniae", "Streptococcus mitis"],
    "Streptococcus_pyogenes": ["Streptococcus pyogenes"],
    "Vibrio_cholerae": ["Vibrio cholerae"],
    "Vibrio_parahaemolyticus": ["Vibrio parahaemolyticus"],
    "Vibrio_vulnificus": ["Vibrio vulnificus"],
}
PARTLY_CURATED = {"Bordetella pertussis", "Helicobacter pylori", "Staphylococcus epidermidis"}
# a = acquired resistance, m = mutational, v = virulence, s = stress response
CURATED = {
    "Acinetobacter baumannii": "ams", "Bacillus cereus": "av", "Bordetella pertussis": "m",
    "Burkholderia cepacia": "amv", "Burkholderia mallei": "am",
    "Burkholderia pseudomallei": "amv", "Campylobacter *": "ams",
    "Citrobacter freundii": "am", "Clostridioides difficile": "amv",
    "Clostridium botulinum": "av", "Clostridium perfringens": "av",
    "Corynebacterium diphtheriae": "amv", "Cronobacter *": "a",
    "Enterobacter cloacae": "ams", "Enterococcus faecalis": "ams",
    "Enterococcus faecium": "ams", "Escherichia *": "amvs",
    "Flavobacterium psychrophilum": "a", "Haemophilus influenzae": "am",
    "Helicobacter pylori": "am", "Klebsiella aerogenes": "am", "Klebsiella oxytoca": "amv",
    "Klebsiella pneumoniae": "amv", "Legionella pneumophila": "a",
    "Listeria monocytogenes": "as", "Morganella morganii": "a",
    "Neisseria meningitidis": "ams", "Neisseria gonorrhoeae": "ams",
    "Photobacterium damselae": "a", "Pseudomonas aeruginosa": "ams",
    "Pseudomonas putida": "a", "Salmonella *": "amvs", "Serratia marcescens": "am",
    "Staphylococcus aureus": "amvs", "Staphylococcus epidermidis": "am",
    "Staphylococcus pseudintermedius": "amv", "Streptococcus agalactiae": "am",
    "Streptococcus iniae": "a", "Streptococcus pneumoniae": "am",
    "Streptococcus pyogenes": "am", "Vibrio cholerae": "am", "Vibrio parahaemolyticus": "am",
    "Vibrio vulnificus": "am", "Yersinia enterocolitica": "avs", "Yersinia pestis": "av",
    "Yersinia ruckeri": "av",
}


def split_label(label):
    """'Genus a/b' -> ('Genus', ['a', 'b']); a genus-wide label has no epithets."""
    words = label.replace("_", " ").split()
    epithets = [e for e in " ".join(words[1:]).split("/") if e and e not in ("spp", "spp.")]
    return words[0], epithets


def species_of(row):
    """Species a scheme is listed under, whether it is genus-wide, and current names."""
    if (row["provider"], row["scheme"]) in NARROWER:
        return NARROWER[(row["provider"], row["scheme"])], False, []
    genus, epithets = split_label(row["species"])
    taxa = [split_label(t) for t in row["taxa"].split(";") if t]
    declared = ["%s %s" % (g, e) for g, es in taxa for e in es]
    if not epithets:
        # Filed under a genus, but the provider says which species it was designed for.
        return (declared, False, []) if declared else ([genus + " spp."], True, [])
    named = ["%s %s" % (genus, e) for e in epithets]
    if len(named) == 1:
        renamed = [d for d in declared if d.split()[0] != genus]
        if renamed:
            return named, False, renamed
        # Other species of the genus are added only when the scheme's own one is among them.
        return named + [d for d in declared if d not in named and named[0] in declared], False, []
    return named + [d for d in declared if d not in named], False, []


def scheme_name(row):
    name = row["scheme"]
    if row["provider"] == "pasteur":  # "<database> <scheme>"; the link already names the database
        name = name.split(" ", 1)[1]
    return name.replace("_", " ")


def lookup(table, name):
    return table.get(name) or table.get(name.split()[0] + " *")


def supported_in_app(repo):
    text = open(os.path.join(repo, "app/logic/amr.R"), encoding="utf-8").read()
    block = re.search(r"SUPPORTED_AMR_SPECIES <- c\((.*?)\)", text, re.S).group(1)
    tokens = set(re.findall(r'"([^"]+)"', block))
    if "Vibrio_vulfinicus" in tokens:  # abritAMR's spelling
        tokens.add("Vibrio_vulnificus")
    return tokens


def amr_record(name, in_app):
    if name.split()[0] in FUNGI:
        return None
    key = name.replace(" spp.", " *")
    record = {"curated": lookup(CURATED, key) or ""}
    for option, covered in ORGANISM_OPTIONS.items():
        if key in covered or key.split()[0] + " *" in covered:
            record["option"] = option
            record["app"] = option in in_app
            if name in PARTLY_CURATED:
                record["partly"] = True
    return record


def pictures(repo, metadata):
    """Cleared pictures by species name, converted to WebP."""
    cleared = json.load(open(CLEARED, encoding="utf-8"))["images"]
    os.makedirs(IMG_DIR, exist_ok=True)
    keep, out = set(), {}
    for rec in metadata:
        entry = cleared.get(rec["abb"])
        if not entry:
            continue
        genus, epithets = split_label(re.sub(r"_?\(.*\)", "", rec["species"]))
        # The picture of a group shows its first-named species.
        name = "%s %s" % (genus, epithets[0]) if epithets else genus + " spp."
        if name in out:
            continue
        source = Image.open(os.path.join(repo, "app/static/species", rec["abb"] + ".png"))
        file = rec["abb"].lower().replace("_", "-") + ".webp"
        source.convert("RGB").save(os.path.join(IMG_DIR, file), "WEBP", quality=82, method=6)
        keep.add(file)
        out[name] = {"file": file, "w": source.width, "h": source.height, **entry}
    for old in os.listdir(IMG_DIR):
        if old.endswith(".webp") and old not in keep:
            os.remove(os.path.join(IMG_DIR, old))
    return out


def build(repo):
    base = os.path.join(repo, "app/logic/data")
    rows = list(csv.DictReader(open(os.path.join(base, "scheme_index.csv"), encoding="utf-8")))
    metadata = json.load(open(os.path.join(base, "species_metadata.json"), encoding="utf-8"))
    in_app = supported_in_app(repo)
    images = pictures(repo, metadata)

    taxonomy, family = {}, {}
    for rec in metadata:
        genus, epithets = split_label(re.sub(r"_?\(.*\)", "", rec["species"]))
        # Taxa NCBI has moved to another genus say nothing about the rest of the old one.
        if rec["scientific_name"].split()[0] == genus:
            family.setdefault(genus, rec["lineage"].get("family"))
        if len(epithets) < 2:
            taxonomy["%s %s" % (genus, epithets[0]) if epithets else genus + " spp."] = rec["ncbi_taxid"]

    species = {}
    for row in rows:
        names, genus_wide, renamed = species_of(row)
        scheme = {"type": row["type"], "db": row["provider"], "name": scheme_name(row), "url": row["url"]}
        if len(names) > 1:
            scheme["shared"] = True
        for name in names:
            entry = species.setdefault(name, {"schemes": [], "aka": set()})
            entry["schemes"].append(scheme)
            entry["aka"].update(renamed)

    order = lambda s: (TYPES.index(s["type"]), list(PROVIDERS).index(s["db"]), s["name"])
    out = []
    for name in sorted(species):
        entry = species[name]
        genus = name.split()[0]
        wide = [] if name.endswith("spp.") else species.get(genus + " spp.", {"schemes": []})["schemes"]
        shown = DISPLAY.get(name, name)
        item = {
            "id": re.sub(r"[^a-z0-9]+", "-", shown.lower()).strip("-"),
            "name": shown,
            "schemes": sorted(entry["schemes"], key=order),
        }
        aka = sorted(entry["aka"] | set(EXTRA_AKA.get(name, [])))
        if aka:
            item["aka"] = aka
        if name in COVERS:
            item["covers"] = COVERS[name]
        if wide:
            item["genusWide"] = sorted(wide, key=order)
        if family.get(genus) and not entry["aka"]:
            item["family"] = family[genus]
        if taxonomy.get(name):
            item["taxid"] = taxonomy[name]
        amr = amr_record(name, in_app)
        if amr:
            item["amr"] = amr
        else:
            item["fungus"] = True
        if name in images:
            item["img"] = images[name]
        out.append(item)
    return rows, out


def esc(text):
    return html.escape(str(text), quote=True)


def styled(name):
    """Scientific names are set in italics, 'spp.' and 'Candidatus' differ by convention."""
    if name.endswith(" spp."):
        return "<i>%s</i> spp." % esc(name[:-5])
    if name.startswith("Candidatus "):
        return "<i>Candidatus</i> %s" % esc(name[11:])
    return "<i>%s</i>" % esc(name)


def card(item):
    every = item["schemes"] + item.get("genusWide", [])
    types = [t for t in TYPES if any(s["type"] == t for s in every)]
    dbs = [p for p in PROVIDERS if any(s["db"] == p for s in every)]
    point = bool(item.get("amr", {}).get("option"))
    img = item.get("img")
    if img:
        thumb = ('<img src="/assets/img/species/%s" width="%d" height="%d" loading="lazy" decoding="async" alt="" />'
                 % (img["file"], img["w"], img["h"]))
    else:
        thumb = '<span class="sc-noimg" aria-hidden="true"></span>'
    badges = "".join('<span class="sc-b sc-b-%s">%s</span>' % (t.lower(), t) for t in types)
    if point:
        badges += '<span class="sc-b sc-b-amr">AMR mutations</span>'
    search = " ".join([item["name"]] + item.get("aka", []) + item.get("covers", [])).lower()
    return (
        '<li data-name="%s" data-types="%s" data-dbs="%s" data-n="%d"%s><a class="sc-card" href="#%s">'
        '<span class="sc-thumb">%s</span><span class="sc-body"><span class="sc-name">%s</span>'
        '<span class="sc-badges">%s</span><span class="sc-dbs">%s</span></span></a></li>'
        % (esc(search), " ".join(types), " ".join(dbs), len(item["schemes"]), ' data-amr' if point else "", esc(item["id"]),
           thumb, styled(item["name"]), badges,
           " ".join("<span>%s%s</span>" % (esc(PROVIDERS[d]), " ·" if d != dbs[-1] else "") for d in dbs))
    )


def credit(item):
    img = item["img"]
    licence = esc(img["license"])
    if img.get("license_url"):
        licence = '<a href="%s" target="_blank" rel="noopener license">%s</a>' % (esc(img["license_url"]), licence)
    return '<li>%s: %s, %s, <a href="%s" target="_blank" rel="noopener">source</a></li>' % (
        styled(item["name"]), esc(img["author"]), licence, esc(img["source"]))


def fill(page, marker, content):
    pattern = r"(<!-- build:%s -->).*?(<!-- /build -->)" % re.escape(marker)
    page, n = re.subn(pattern, lambda m: m.group(1) + content + m.group(2), page, flags=re.S)
    if not n:
        sys.exit("marker missing in surveillance/species.html: " + marker)
    return page


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rows, items = build(sys.argv[1])
    single = [i for i in items if not i["name"].endswith("spp.")]
    with open(DATA, "w", encoding="utf-8") as f:
        json.dump({"providers": PROVIDERS, "species": items}, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")

    page = open(PAGE, encoding="utf-8").read()
    page = fill(page, "n-species", str(len(single)))
    page = fill(page, "n-genus", str(len(items) - len(single)))
    page = fill(page, "n-schemes", str(len(rows)))
    page = fill(page, "n-dbs", str(len(PROVIDERS)))
    for p in PROVIDERS:
        page = fill(page, "n-" + p, str(sum(r["provider"] == p for r in rows)))
    page = fill(page, "cards", "\n" + "\n".join(card(i) for i in items) + "\n")
    page = fill(page, "credits", "\n" + "\n".join(credit(i) for i in items if "img" in i) + "\n")
    with open(PAGE, "w", encoding="utf-8") as f:
        f.write(page)
    print("%d species, %d genus-wide entries, %d schemes, %d pictures"
          % (len(single), len(items) - len(single), len(rows), sum("img" in i for i in items)))


if __name__ == "__main__":
    main()
