"""Instant search index: neighbourhoods, constituencies, police stations and every named street → wards."""
import json, math, os, re, collections
from shapely.geometry import shape, LineString
from shapely.strtree import STRtree

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "site", "data")
K = 111320; COS = math.cos(math.radians(22.55))
wards = json.load(open(os.path.join(D, "wards144.geojson")))["features"]
geo = [shape(f["geometry"]) for f in wards]
wid = [f["properties"]["ward"] for f in wards]          # 142 stands for Joka (142–144)
info = json.load(open(os.path.join(HERE, "wardinfo.json")))
tree = STRtree(geo)

entries = collections.defaultdict(lambda: {"w": set(), "t": None})
def add(name, kind, w):
    name = re.sub(r"\s+", " ", name).strip(" ,.-()")
    if len(name) < 3 or name.lower() in ("kolkata", "part", "parts"): return
    e = entries[(name.lower(), kind)]; e["n"] = name; e["t"] = kind; e["w"].add(w)

for w, v in info.items():
    w = int(w); w = 142 if w >= 142 else w
    for piece in re.split(r"[,;()/]|\band\b", v.get("neighbourhoods", "")):
        add(re.sub(r"^(northern|southern|eastern|western|north|south|east|west|part of|parts of)\s+", "", piece.strip(), flags=re.I), "area", w)
    for ac in re.split(r",|\band\b", v.get("assembly", "")): add(ac, "assembly", w)
    if v.get("loksabha"): add(v["loksabha"], "loksabha", w)
    for ps in re.split(r",", v.get("police", "")): add(ps, "police", w)

# named streets: wards each one actually runs through (at least 30 m inside)
E = json.load(open(os.path.join(HERE, "src", "osm_lines.json")))["elements"]
roads = collections.defaultdict(list)
for e in E:
    t = e.get("tags", {})
    if "highway" not in t or "name" not in t or "geometry" not in e: continue
    roads[t["name"].strip()].append(LineString([(p["lon"], p["lat"]) for p in e["geometry"]]))
for name, ls in roads.items():
    for l in ls:
        for i in tree.query(l):
            inside = l.intersection(geo[i])
            if inside.length * K > 30: add(name, "road", wid[i])

out = sorted(([e["n"], e["t"], sorted(e["w"])] for e in entries.values()), key=lambda x: (x[1] != "area", x[0].lower()))
json.dump(out, open(os.path.join(D, "search.json"), "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(info, open(os.path.join(D, "wardinfo.json"), "w"), ensure_ascii=False, separators=(",", ":"))
print(collections.Counter(x[1] for x in out), f"{os.path.getsize(os.path.join(D, 'search.json')) / 1024:.0f} KB")
