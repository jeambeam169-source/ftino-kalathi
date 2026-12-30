#!/usr/bin/env python3
"""Τραβάει τιμές από ΑΒ, My Market και Lidl για τη λίστα προϊόντων items.py
και γράφει prices.json για τη σελίδα."""
import json, re, html, time, sys, unicodedata, urllib.parse, urllib.request, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
try:
    ATH = ZoneInfo("Europe/Athens")
except ZoneInfoNotFoundError:  # Windows χωρίς το πακέτο tzdata: τοπική ώρα του υπολογιστή
    ATH = None
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from items import ITEMS

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"

def get(url, data=None, headers=None):
    h = {"User-Agent": UA, "Accept-Language": "el-GR,el"}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h)
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode("utf8")
        except Exception as e:
            err = e
            time.sleep(2 * (i + 1))
    print("FAIL", url, err, file=sys.stderr)
    return ""

def norm(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.replace("ς", "σ")

def num(s):
    return float(s.replace(".", "").replace(",", ".")) if "," in s else float(s)

UNIT_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(kg|κιλ|κ\.|gr|g|γρ|ml|lt|l|λιτ|λτ)\b", re.I)
MULTI_RE = re.compile(r"(\d+)\s*[xχ×]\s*(\d+(?:[.,]\d+)?)\s*(kg|gr|g|γρ|ml|lt|l)\b", re.I)

def size_from_name(name):
    """Επιστρέφει ποσότητα σε kg ή lt, αν φαίνεται στο όνομα."""
    n = name.lower()
    m = MULTI_RE.search(n)
    if m:
        cnt, q, u = int(m.group(1)), num(m.group(2)), m.group(3)
    else:
        m = UNIT_RE.search(n)
        if not m:
            return None
        cnt, q, u = 1, num(m.group(1)), m.group(2)
    if u in ("gr", "g", "γρ", "ml"):
        q /= 1000
    return cnt * q if q > 0 else None

def unit_from_label(txt):
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*€", txt or "")
    return num(m.group(1)) if m else None

# ---------- ΑΒ ----------
AB_Q = ('query S($lang:String $searchQuery:String $pageSize:Int $pageNumber:Int){productSearch:productSearchV2('
        'lang:$lang searchQuery:$searchQuery pageSize:$pageSize pageNumber:$pageNumber){products{code name '
        'manufacturerName url price{value supplementaryPriceLabel1}}}}')

def ab(q):
    body = json.dumps({"operationName": "S", "query": AB_Q,
                       "variables": {"lang": "gr", "searchQuery": q, "pageSize": 50, "pageNumber": 0}}).encode()
    t = get("https://www.ab.gr/api/v1/", body, {"content-type": "application/json",
            "x-apollo-operation-name": "S", "apollographql-client-name": "gr-ab-web-stores"})
    out = []
    try:
        prods = json.loads(t)["data"]["productSearch"]["products"]
    except Exception:
        return out
    for p in prods:
        pr = p.get("price") or {}
        if not pr.get("value"):
            continue
        name = " ".join(x for x in [p.get("manufacturerName"), p["name"]] if x)
        out.append({"name": name, "price": pr["value"],
                    "unit": unit_from_label(pr.get("supplementaryPriceLabel1")),
                    "url": "https://www.ab.gr" + (p.get("url") or "")})
    return out

# ---------- My Market ----------
def mymarket(q):
    t = get("https://www.mymarket.gr/search?query=" + urllib.parse.quote(q))
    # παράθυρα προσφορών (π.χ. «Γιορτινά Combos») μπαίνουν μέσα στην κάρτα ενός προϊόντος, με τιμές άλλων προϊόντων
    # (έχουν κι άλλα παράθυρα μέσα τους, γι' αυτό μετράμε το βάθος)
    depth, keep = 0, []
    for x in re.split(r"(<dialog\b|</dialog>)", t):
        if x == "<dialog":
            depth += 1
        elif x == "</dialog>":
            depth = max(0, depth - 1)
        elif not depth:
            keep.append(x)
    t = "".join(keep)
    found = {}
    parts = t.split('data-google-analytics-item-param="')
    for prev, part in zip(parts, parts[1:]):
        try:
            d = json.loads(html.unescape(part.split('"', 1)[0]))
        except Exception:
            continue
        w = re.search(r'price-whole">\s*([\d.]+)\s*<', part)
        f = re.search(r'price-fraction">\s*(\d+)\s*<', part)
        # ετικέτες: «Βασική τιμή» (πριν την έκπτωση), «Τιμή κιλού/λίτρου», «Χαμηλότερη τιμή 30 ημερών»
        m = None
        for val, lab in re.findall(r'measure-label-wrapper[^"]*">\s*<span[^>]*>([^<]+)</span>\s*<span[^>]*>([^<]+)</span>', part):
            if norm(html.unescape(lab)).strip() in ("τιμη κιλου", "τιμη λιτρου"):
                m = re.match(r"(.*)", val)
                break
        # το link του προϊόντος είναι στο ίδιο <a>, πριν από το param (μετά μπορεί να ακολουθεί άλλο προϊόν)
        u = re.search(r'<a href="(https://www\.mymarket\.gr/[^"]+)"[^<]*$', prev)
        r = found.setdefault(d["id"], {"name": html.unescape(d["name"]), "price": None, "unit": None, "url": ""})
        if w and r["price"] is None:
            r["price"] = float(w.group(1).replace(".", "") + "." + (f.group(1) if f else "0"))
        if m and r["unit"] is None:
            r["unit"] = unit_from_label(m.group(1))
        if u and not r["url"]:
            r["url"] = u.group(1)
    out = []
    urls = [r["url"] for r in found.values()]
    for r in found.values():
        # ίδιο link σε διαφορετικά προϊόντα: η τιμή ανήκει σε άλλο, καλύτερα καμία τιμή παρά λάθος
        if r["price"] is None or (r["url"] and urls.count(r["url"]) > 1):
            continue
        if "τιμη κιλου" in norm(r["name"]):
            r["unit"] = r["price"]
            r["name"] = re.sub(r"\s*Τιμή Κιλού", "", r["name"], flags=re.I) + " (χύμα, τιμή κιλού)"
        out.append(r)
    return out

# ---------- Lidl ----------
def lidl_unit(bp, first=False):
    """"1 Kg = Από 0,80 € σε 0,64€" -> τιμή κιλού/λίτρου (τελευταία ή πρώτη τιμή)."""
    bp = bp.get("text") if isinstance(bp, dict) else bp
    if not bp:
        return None
    vals = re.findall(r"(\d+(?:[.,]\d+)?)\s*€", bp)
    if not vals:
        return None
    unit = num(vals[0] if first else vals[-1])
    m = re.match(r"\s*(\d+(?:[.,]\d+)?)\s*(kg|l|lt|g|ml)", bp, re.I)
    if m and m.group(2).lower() in ("g", "ml"):
        unit = unit * 1000 / num(m.group(1))
    return round(unit, 2)

def lidl_date(v):
    """unix ή ISO -> 'ΗΗ/ΜΜ' ώρα Ελλάδας."""
    try:
        if isinstance(v, (int, float)):
            d = datetime.datetime.fromtimestamp(v, datetime.timezone.utc)
        else:
            d = datetime.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        return d.astimezone(ATH).strftime("%d/%m")
    except Exception:
        return None

def lidl(q):
    t = get("https://www.lidl-hellas.gr/q/api/search?locale=el_GR&assortment=GR&version=v2.0.0&fetchsize=50&q="
            + urllib.parse.quote(q))
    out = []
    try:
        items = json.loads(t).get("items", [])
    except Exception:
        return out
    for it in items:
        g = it.get("gridbox", {}).get("data", {})
        p = g.get("price") or {}
        lp = (g.get("lidlPlus") or [{}])[0].get("price") or {}
        # λεπτομέρειες Lidl Plus (παλιά τιμή, λήξη) από regionsPrices
        lpx = {}
        for rp in (g.get("regionsPrices") or {}).values():
            lpx = ((rp or {}).get("currentLidlPlusPrice") or {}).get("price") or {}
            if lpx:
                break
        r = None
        if p.get("price"):
            r = {"price": p["price"], "unit": lidl_unit(p.get("basePrice"))}
            if p.get("oldPrice") and p["oldPrice"] > p["price"]:
                d = p.get("discount") or {}
                r["promo"] = {"old": p["oldPrice"], "pct": d.get("percentageDiscount"),
                              "until": lidl_date(g.get("storeEndDate"))}
        elif lp.get("price"):
            # μόνο τιμή Lidl Plus: κανονική = η «παλιά» τιμή της προσφοράς
            old = lpx.get("oldPrice") or (lpx.get("discount") or {}).get("deletedPrice")
            if old:
                r = {"price": old, "unit": lidl_unit(lp.get("basePrice"), first=True)}
        if not r:
            continue
        # χύμα: "Το κιλό" / "Το λίτρο" χωρίς τιμή μονάδας -> η τιμή είναι ήδη ανά κιλό/λίτρο
        if r["unit"] is None and norm((p.get("packaging") or {}).get("text") or "").strip() in ("το κιλο", "το λιτρο"):
            r["unit"] = r["price"]
        # προσφορά φυλλαδίου που δεν έχει ξεκινήσει ακόμα
        st = g.get("storeStartDate")
        if isinstance(st, (int, float)) and st > time.time():
            r["from"] = lidl_date(st)
        if lp.get("price") and lp["price"] < r["price"]:
            r["plus"] = {"price": lp["price"], "unit": lidl_unit(lp.get("basePrice")),
                         "limit": lp.get("prefix") or None, "until": lidl_date(lpx.get("endDate"))}
        r.update({"name": g.get("fullTitle", ""), "url": "https://www.lidl-hellas.gr" + (g.get("canonicalUrl") or "")})
        out.append(r)
    return out

# ---------- Μασούτης ----------
# Το site δίνει πρώτα κλειδί επισκέπτη (GetCred) και μετά ψάχνει με αυτό.
MS_API = "https://www.masoutis.gr/api/eshop/"
_ms_cred = {}

def masoutis_cred(fresh=False):
    if fresh or not _ms_cred:
        c = json.loads(get(MS_API + "GetCred", headers={"Content-Type": "application/json"}) or "{}")
        _ms_cred.clear()
        _ms_cred.update({k: str(c.get(k, "")) for k in ("Uid", "Usl", "Key")})
    return _ms_cred

def masoutis(q):
    body = json.dumps({"PassKey": "Sc@NnSh0p", "Itemcode": q, "ItemDescr": "0", "IfWeight": "1", "ServiceResponse": "",
                       "Token": "", "Zip": "", "BrandName": "", "TeamId": "", "ExtraFilter": ""}).encode()
    prods = None
    for fresh in (False, True):
        h = {"Content-Type": "application/json"}
        h.update(masoutis_cred(fresh))
        try:
            prods = json.loads(get(MS_API + "SearchAllItemsWithCouponsV2", body, h) or "null")
            if isinstance(prods, list):
                break
        except Exception:
            prods = None
    out = []
    for p in prods or []:
        try:
            start, pos = float(p.get("StartPrice") or 0), float(p.get("PosPrice") or 0)
        except (TypeError, ValueError):
            continue
        price = pos or start
        if not price or not p.get("ItemDescr"):
            continue
        unit = unit_from_label(p.get("ItemVolume"))
        r = {"name": " ".join(p["ItemDescr"].split()).rstrip("."), "price": price, "unit": unit,
             "url": p.get("ItemDescrLink") or ""}
        if start and pos and pos < start - 0.004:
            r["promo"] = {"pct": round((1 - pos / start) * 100)}
        out.append(r)
    return out

STORES = {"ab": ab, "mymarket": mymarket, "lidl": lidl, "masoutis": masoutis}

def has(n, tok):
    if tok.endswith("!"):
        return re.search(r"(?<!\w)" + re.escape(tok[:-1]) + r"(?!\w)", n) is not None
    return tok in n

COUNT_RE = {"wash": r"(\d+)\s*(?:μεζ|μεζουρ|πλυσ|wash|mez)", "roll": r"(\d+)\s*(?:ρολ|τεμ)"}

def match(item, prods):
    inc = [norm(x) for x in item.get("inc", [])]
    exc = [norm(x) for x in item.get("exc", [])]
    per = item.get("per")
    res = []
    for p in prods:
        n = norm(p["name"])
        if inc and not any(all(has(n, w) for w in grp.split("+")) for grp in inc):
            continue
        if any(has(n, w) for w in exc):
            continue
        if per in COUNT_RE:
            m = re.search(COUNT_RE[per], n)
            p["cmp"] = round(p["price"] / int(m.group(1)), 3) if m and int(m.group(1)) > 0 else None
        elif per == "τεμ":
            p["cmp"] = p["price"]
        else:
            if per == "lt" and p["unit"] and p["unit"] < 0.3 and "μεζ" in n:
                p["unit"] = None
            if p["unit"] is None:
                s = size_from_name(p["name"])
                if s:
                    p["unit"] = round(p["price"] / s, 2)
            p["cmp"] = p["unit"]
        if p.get("plus") and p["cmp"]:
            p["plus"] = dict(p["plus"], cmp=round(p["cmp"] * p["plus"]["price"] / p["price"], 3 if per in COUNT_RE else 2))
        if p["cmp"]:
            res.append(p)
    res.sort(key=lambda p: p["cmp"])
    return res

def run():
    jobs = [(it, s) for it in ITEMS for s in STORES]
    def work(j):
        it, s = j
        if s == "masoutis":
            it = dict(it, inc=it.get("ms_inc", it.get("inc", [])))
            return it["id"], s, match(it, STORES[s](it.get("ms_q", it["q"])))
        return it["id"], s, match(it, STORES[s](it["q"]))
    data = {it["id"]: {} for it in ITEMS}
    soon = {it["id"]: {} for it in ITEMS}
    with ThreadPoolExecutor(6) as ex:
        for iid, s, res in ex.map(work, jobs):
            # προσφορές που δεν ξεκίνησαν: μόνο σημείωση, όχι στη σύγκριση
            data[iid][s] = [p for p in res if not p.get("from")][:4]
            later = [p for p in res if p.get("from")]
            if later:
                soon[iid][s] = later[:1]
    out = {"updated": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
           "items": [{k: it[k] for k in ("id", "name", "cat", "per")} | {"offers": data[it["id"]]} | ({"soon": soon[it["id"]]} if soon[it["id"]] else {}) for it in ITEMS]}
    path = sys.argv[1] if len(sys.argv) > 1 else __file__.rsplit("/", 1)[0] + "/prices.json"
    json.dump(out, open(path, "w", encoding="utf8"), ensure_ascii=False)
    for it in out["items"]:
        print(it["name"], {s: (o[0]["cmp"] if o else "-") for s, o in it["offers"].items()})

if __name__ == "__main__":
    run()
