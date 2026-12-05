"""Bring the Kolkata Ward Map's ward data into Mohanagar (the Wards module): ward facts, search index, labels,
Fire Reach by ward, boroughs and public places. Run after the Ward Map's tools/build_firereach.py."""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "..", "kolkata-ward-map", "data")
OUT = os.path.join(ROOT, "docs", "data")

def rnd(o, k=5):
    if isinstance(o, float): return round(o, k)
    if isinstance(o, list): return [rnd(x, k) for x in o]
    if isinstance(o, dict): return {a: rnd(b, k) for a, b in o.items()}
    return o

for name, out in [("wardinfo.json", "wardinfo.json"), ("search.json", "search.json"), ("labels.geojson", "ward_labels.geojson"),
                  ("firereach.json", "ward_fire.json"), ("boroughs.geojson", "boroughs.geojson"), ("places.geojson", "places.geojson")]:
    d = rnd(json.load(open(os.path.join(SRC, name))))
    json.dump(d, open(os.path.join(OUT, out), "w"), ensure_ascii=False, separators=(",", ":"))
    print(out, os.path.getsize(os.path.join(OUT, out)))
