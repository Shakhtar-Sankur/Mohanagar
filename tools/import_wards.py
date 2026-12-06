"""Bring the Kolkata Ward Map's ward data into Mohanagar (the Wards module): ward facts, search index, labels,
Fire Reach by ward, boroughs and public places. Run after tools/wardmap/build_firereach.py."""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "..", "kolkata-ward-map", "data")
OUT = os.path.join(ROOT, "docs", "data")

def rnd(o, k=5):
    if isinstance(o, float): return round(o, k)
    if isinstance(o, list): return [rnd(x, k) for x in o]
    if isinstance(o, dict): return {a: rnd(b, k) for a, b in o.items()}
    return o

# Fire Reach by ward is rebuilt here by tools/wardmap/build_firereach.py (docs/data/firereach.json); the other ward files
# are fixed and come from the Kolkata Ward Map's data when that repository is checked out next to this one.
for name, out in [("wardinfo.json", "wardinfo.json"), ("search.json", "search.json"), ("labels.geojson", "ward_labels.geojson"),
                  ("firereach.json", "ward_fire.json"), ("boroughs.geojson", "boroughs.geojson"), ("places.geojson", "places.geojson")]:
    src = os.path.join(OUT if name == "firereach.json" else SRC, name)
    if not os.path.exists(src): print("kept", out); continue
    d = rnd(json.load(open(src)))
    json.dump(d, open(os.path.join(OUT, out), "w"), ensure_ascii=False, separators=(",", ":"))
    print(out, os.path.getsize(os.path.join(OUT, out)))
