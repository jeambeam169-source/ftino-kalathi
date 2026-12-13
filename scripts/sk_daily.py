#!/usr/bin/env python3
"""Καθημερινή ενημέρωση τιμών Σκλαβενίτη (τρέχει στο MSI από προγραμματισμένη εργασία).

1. Κατεβάζει την τελευταία έκδοση του scraper και της λίστας προϊόντων από το GitHub.
2. Τραβάει τις τιμές από το sklavenitis.gr.
3. Ανεβάζει το data/sk.json στο GitHub με το token της μεταβλητής KALATHI_GH_TOKEN.
   Η εφαρμογή το διαβάζει σε κάθε άνοιγμα.
"""
import base64, datetime, json, os, sys, urllib.error, urllib.request

REPO = "jeambeam169-source/ftino-kalathi"
RAW = f"https://raw.githubusercontent.com/{REPO}/main/"
API = f"https://api.github.com/repos/{REPO}/contents/data/sk.json"
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "scraper")


def fetch_code():
    os.makedirs(SRC, exist_ok=True)
    for f in ("scrape.py", "items.py", "sklavenitis.py"):
        with urllib.request.urlopen(RAW + "scraper/" + f, timeout=60) as r:
            open(os.path.join(SRC, f), "wb").write(r.read())


def gh(method, url, token, body=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body else None, headers={
        "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
        "User-Agent": "kalathi-sk", "X-GitHub-Api-Version": "2022-11-28"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def upload(path, token):
    try:
        sha = gh("GET", API + "?ref=main", token)["sha"]
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        sha = None
    body = {"message": "Τιμές Σκλαβενίτη " + datetime.date.today().isoformat(), "branch": "main",
            "content": base64.b64encode(open(path, "rb").read()).decode()}
    if sha:
        body["sha"] = sha
    gh("PUT", API, token, body)


def main():
    token = os.environ.get("KALATHI_GH_TOKEN")
    if not token:
        sys.exit("Λείπει το KALATHI_GH_TOKEN")
    fetch_code()
    sys.path.insert(0, SRC)
    import sklavenitis
    out = os.path.join(HERE, "sk.json")
    sklavenitis.run(out)          # σταματά μόνο του αν βρει πολύ λίγες τιμές
    upload(out, token)
    print("Ανέβηκε", datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))


if __name__ == "__main__":
    main()
