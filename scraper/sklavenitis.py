#!/usr/bin/env python3
"""Τιμές Σκλαβενίτη για τη λίστα items.py.

Τρέχει τοπικά (στον υπολογιστή, όχι στο GitHub Actions, γιατί το
sklavenitis.gr κόβει τα cloud IP). Γράφει data/sk.json, που το διαβάζει
η εφαρμογή μαζί με το prices.json.

    python scraper/sklavenitis.py data/sk.json
"""
import datetime, html, json, os, re, sys, time, urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scrape
from items import ITEMS

MIN_FOUND = 25  # αν βρεθούν λιγότερα, κάτι πήγε στραβά: κρατάμε τα χθεσινά


def sklavenitis(q):
    t = scrape.get("https://www.sklavenitis.gr/apotelesmata-anazitisis/?q=" + urllib.parse.quote(q))
    out = []
    for part in t.split('class="product__titleWrap"')[1:]:
        a = re.search(r'<a href="([^"]+)" class="product__title">\s*([^<]+?)\s*</a>', part)
        p = re.search(r'data-price="([\d.,]+)"', part)
        if not a or not p:
            continue
        # «Τιμή αναγωγής» = τιμή ανά κιλό/λίτρο όπως τη δίνει το site
        u = re.search(r'priceAnagogis">.*?priceContainer__price">.*?</span>\s*([\d.,]+)\s*(?:€|&#x20AC;)', part, re.S)
        unit = scrape.num(u.group(1)) if u else None
        # χύμα (φρούτα, λαχανικά κλπ): η τιμή είναι ήδη «/κιλό» και δεν έχει τιμή αναγωγής
        sf = re.search(r'data-price="[\d.,]+"[^>]*>.{0,300}?class="suffix">([^<]*)<', part, re.S)
        if unit is None and sf and scrape.norm(html.unescape(sf.group(1))).strip(" /.") in ("κιλο", "λιτρο"):
            unit = scrape.num(p.group(1))
        out.append({"name": html.unescape(a.group(2)), "price": scrape.num(p.group(1)),
                    "unit": unit,
                    "url": "https://www.sklavenitis.gr" + a.group(1)})
    return out


def run(path):
    items = {}
    for it in ITEMS:
        res = scrape.match(it, sklavenitis(it.get("sk_q") or it["q"]))
        if res:
            items[it["id"]] = res
        print(("OK " if res else "-- ") + it["name"], res[0]["cmp"] if res else "")
        time.sleep(1)  # ήπιος ρυθμός, ένα αίτημα το δευτερόλεπτο
    print("Βρέθηκαν", len(items), "/", len(ITEMS))
    if len(items) < MIN_FOUND:
        sys.exit("Πολύ λίγες τιμές, δεν αλλάζω το " + path)
    out = {"updated": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), "items": items}
    with open(path, "w", encoding="utf8") as f:
        json.dump(out, f, ensure_ascii=False)


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "sk.json")
