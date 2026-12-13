#!/usr/bin/env python3
"""Προσθέτει τη σημερινή καλύτερη τιμή ανά προϊόν/κατάστημα στο history.json (κρατάει 180 μέρες)."""
import json, sys, os
prices_path, hist_path = sys.argv[1], sys.argv[2]
p = json.load(open(prices_path, encoding="utf8"))
h = json.load(open(hist_path, encoding="utf8")) if os.path.exists(hist_path) else {"dates": [], "items": {}}
day = p["updated"][:10]
if h["dates"] and h["dates"][-1] == day:          # ξανατρέξιμο την ίδια μέρα: αντικατάσταση
    idx = len(h["dates"]) - 1
else:
    h["dates"].append(day); idx = len(h["dates"]) - 1
for it in p["items"]:
    row = h["items"].setdefault(it["id"], {})
    for s, offers in it["offers"].items():
        arr = row.setdefault(s, [])
        while len(arr) < idx:
            arr.append(None)
        v = offers[0]["cmp"] if offers else None
        if len(arr) == idx: arr.append(v)
        else: arr[idx] = v
for row in h["items"].values():                 # ίδιο μήκος παντού
    for s in row:
        row[s] += [None] * (len(h["dates"]) - len(row[s]))
KEEP = 180
if len(h["dates"]) > KEEP:
    cut = len(h["dates"]) - KEEP
    h["dates"] = h["dates"][cut:]
    for row in h["items"].values():
        for s in row: row[s] = row[s][cut:]
json.dump(h, open(hist_path, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
print("history days:", len(h["dates"]))
