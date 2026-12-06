"""Build the data files for the Kolkata Ward Map (current 144 wards)."""
import json, math, re, html, os, csv
import numpy as np
from shapely.geometry import shape, mapping, LineString, Point
from shapely.ops import polygonize, unary_union
from shapely import set_precision

SRC = os.path.join(os.path.dirname(__file__), "src")
OUT = os.path.join(os.path.dirname(__file__), "site", "data")
os.makedirs(OUT, exist_ok=True)
KM2 = 111.32 * 110.57 * math.cos(math.radians(22.55))  # deg² → km² at Kolkata

# ---- boroughs (from the Corporation's navbox on Wikipedia) ----
page = open(os.path.join(SRC, "kmc_wiki.html"), errors="ignore").read()
txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page)))
nav = txt[txt.find("Borough No. I "):txt.find("Related topics")]
borough = {}
for rom, nums in re.findall(r"Borough No\. ([IVX]+) ([\d ]+)", nav):
    for n in nums.split():
        borough[int(n)] = rom
assert sorted(borough) == list(range(1, 145)), "borough table must cover wards 1-144 exactly"

# ---- city boundary (OSM relation 9381363) ----
rel = json.load(open(os.path.join(SRC, "osm_kmc.json")))["elements"][0]
ring = [LineString([(p["lon"], p["lat"]) for p in m["geometry"]]) for m in rel["members"] if m["type"] == "way"]
city = unary_union(list(polygonize(unary_union(ring))))

# ---- wards 1-141 (DataMeet via OpenCity/Bharatlas) ----
feats = json.load(open(os.path.join(SRC, "wards141.geojson")))["features"]
wards = {}
for f in feats:
    n = int(str(f["properties"]["WARD"]).strip())
    g = shape(f["geometry"]).buffer(0)
    wards[n] = g if n not in wards else wards[n].union(g)
assert sorted(wards) == list(range(1, 142)), sorted(set(range(1, 142)) - set(wards))

# ---- Joka (wards 142-144 together): city minus wards 1-141 ----
rest = city.difference(unary_union(list(wards.values())).buffer(0.00025))
joka = max(getattr(rest, "geoms", [rest]), key=lambda g: g.area).buffer(0.00025).intersection(city)
joka = joka.difference(unary_union(list(wards.values())))

# ---- make the wards a clean partition: overlapping slivers go to the lower-numbered ward ----
taken = None
for n in sorted(wards):
    g = wards[n] if taken is None else wards[n].difference(taken)
    taken = wards[n] if taken is None else taken.union(wards[n])
    wards[n] = g.buffer(0)
joka = joka.difference(taken).buffer(0)

report = {}
# ---- fill the hair-thin gaps between wards: each gap goes to the neighbour it shares most edge with ----
import shapely
parts = dict(wards); parts[142] = joka
domain = unary_union([city] + list(parts.values()))
gaps = domain.difference(unary_union(list(parts.values())))
filled = 0
for gp in getattr(gaps, "geoms", [gaps]):
    if gp.is_empty or gp.area == 0: continue
    halo = gp.buffer(0.00002)
    best = max(parts, key=lambda n: parts[n].intersection(halo).area)
    if parts[best].intersection(halo).area > 0:
        parts[best] = parts[best].union(gp).buffer(0); filled += 1
# drop crumbs (pieces under 50 m²) that the source left as separate islands
for n, g in parts.items():
    if g.geom_type == "MultiPolygon":
        big = [x for x in g.geoms if x.area * KM2 * 1e6 > 50]
        rest = [x for x in g.geoms if x.area * KM2 * 1e6 <= 50]
        if rest and big:
            parts[n] = shapely.MultiPolygon(big) if len(big) > 1 else big[0]
            for r in rest:
                halo = r.buffer(0.00002)
                nb = max((m for m in parts if m != n), key=lambda m: parts[m].intersection(halo).area)
                parts[nb] = parts[nb].union(r).buffer(0)
# rebuild as one planar network: every ward is assembled from the same faces, so neighbours share
# identical edges by construction (no doubled lines, no slivers)
from shapely.ops import polygonize
from shapely.strtree import STRtree
snapped = {n: shapely.set_precision(g, 2e-7) for n, g in parts.items()}
faces = list(polygonize(unary_union([g.boundary for g in snapped.values()])))
keys = list(snapped); ptree = STRtree([snapped[k] for k in keys])
owned = {k: [] for k in keys}
for fc in faces:
    rp = fc.representative_point()
    hits = [keys[i] for i in ptree.query(rp) if snapped[keys[i]].covers(rp)]
    if not hits:
        cands = [keys[i] for i in ptree.query(fc.buffer(0.00002))]
        if not cands: continue
        hits = [max(cands, key=lambda k: snapped[k].intersection(fc.buffer(0.00002)).area)]
    owned[hits[0]].append(fc)
for k in keys:
    if owned[k]: parts[k] = unary_union(owned[k])
# crumbs (< 200 m²) detached from their ward join the neighbour they share the longest edge with
for _ in range(3):
    for k in keys:
        g = parts[k]
        if g.geom_type != "MultiPolygon": continue
        pcs = sorted(g.geoms, key=lambda x: -x.area)
        keep, crumbs = [pcs[0]] + [x for x in pcs[1:] if x.area * KM2 * 1e6 >= 200], [x for x in pcs[1:] if x.area * KM2 * 1e6 < 200]
        if not crumbs: continue
        parts[k] = unary_union(keep)
        for c in crumbs:
            halo = c.buffer(0.00003)
            score = {m: (parts[m].boundary.intersection(c.boundary).length, parts[m].intersection(halo).area)
                     for m in keys if m != k}
            nb = max(score, key=score.get)
            if score[nb] == (0, 0):
                if c.area * KM2 * 1e6 >= 10: parts[k] = unary_union([parts[k], c])  # under 10 m² on the outer edge: dropped
                continue
            parts[nb] = unary_union([parts[nb], c])
report["faces"] = len(faces)
report["coverage_valid_before_simplify"] = bool(shapely.coverage_is_valid([parts[n] for n in sorted(parts)]))
# seamless simplification: shared edges stay identical between neighbours
order = sorted(parts)
simp = shapely.coverage_simplify([parts[n] for n in order], tolerance=0.000015)
report["coverage_valid"] = bool(shapely.coverage_is_valid(simp))
simp = list(simp)  # full precision keeps shared edges identical
report["coverage_valid_after_rounding"] = bool(shapely.coverage_is_valid(simp))
report["gaps_filled"] = filled
CLEAN = dict(zip(order, simp))
for n in wards: wards[n] = parts[n]
joka = parts[142]

# ---- checks ----

allw = list(wards.items())
ov = 0.0
for i in range(len(allw)):
    for j in range(i + 1, len(allw)):
        if allw[i][1].intersects(allw[j][1]):
            ov += allw[i][1].intersection(allw[j][1]).area
report["overlap_m2_total"] = round(ov * KM2 * 1e6)
union = unary_union([g for _, g in allw] + [joka])
report["city_km2"] = round(city.area * KM2, 2)
report["wards_union_km2"] = round(union.area * KM2, 2)
report["gap_km2"] = round(city.difference(union).area * KM2, 3)
report["outside_city_km2"] = round(union.difference(city).area * KM2, 3)


def clean(g, tol=0.000015):
    g = g.simplify(tol, preserve_topology=True)
    return set_precision(g, 1e-6)


out = []
for n, g in sorted(wards.items()):
    out.append({"type": "Feature", "id": n,
                "properties": {"ward": n, "label": str(n), "borough": borough[n],
                               "area_km2": round(g.area * KM2, 2)},
                "geometry": mapping(CLEAN[n])})
out.append({"type": "Feature", "id": 142,
            "properties": {"ward": 142, "label": "142–144", "wards": [142, 143, 144], "borough": "XVI",
                           "area_km2": round(joka.area * KM2, 2), "joka": True},
            "geometry": mapping(CLEAN[142])})
# ---- 2011 Census (from ward pages citing the Census PCA) ----
BD = "০১২৩৪৫৬৭৮৯"
cen_path = os.path.join(os.path.dirname(__file__), "census.json")
cen = json.load(open(cen_path)) if os.path.exists(cen_path) else {}
for f in out:
    p = f["properties"]
    ws = p.get("wards", [p["ward"]])
    rows = [cen.get(str(w), {}) for w in ws]
    if all("pop" in r for r in rows) and rows:
        pop = sum(r["pop"] for r in rows)
        p["pop"] = pop
        p["density"] = round(pop / p["area_km2"])
        if all("male" in r for r in rows):
            m, fe = sum(r["male"] for r in rows), sum(r["female"] for r in rows)
            p["sexratio"] = round(fe * 1000 / m)
        if all("literates" in r and "under6" in r for r in rows):
            p["literacy"] = round(100 * sum(r["literates"] for r in rows) / sum(r["pop"] - r["under6"] for r in rows), 1)
report["census_wards"] = sum(1 for f in out if "pop" in f["properties"])
report["census_total_1_141"] = sum(f["properties"].get("pop", 0) for f in out if not f["properties"].get("joka"))

json.dump({"type": "FeatureCollection", "features": out}, open(os.path.join(OUT, "wards144.geojson"), "w"),
          separators=(",", ":"))

# label points inside each ward
from shapely.ops import polylabel
lab = []
for f in out:
    g = shape(f["geometry"])
    big = max(getattr(g, "geoms", [g]), key=lambda x: x.area)
    pt = polylabel(big, tolerance=0.00002)
    props = {k: f["properties"][k] for k in ("ward", "label", "borough")}
    props["label_bn"] = "".join(BD[int(c)] if c.isdigit() else c for c in props["label"])
    lab.append({"type": "Feature", "properties": props,
                "geometry": {"type": "Point", "coordinates": [round(pt.x, 6), round(pt.y, 6)]}})
json.dump({"type": "FeatureCollection", "features": lab}, open(os.path.join(OUT, "labels.geojson"), "w"),
          separators=(",", ":"))

# boroughs
bf = []
for rom in dict.fromkeys(borough[n] for n in range(1, 145)):
    g = unary_union([CLEAN[n] for n in range(1, 143) if borough.get(n) == rom or (n == 142 and rom == "XVI")])
    bf.append({"type": "Feature", "properties": {"borough": rom,
               "wards": [n for n in range(1, 145) if borough[n] == rom]}, "geometry": mapping(g)})
json.dump({"type": "FeatureCollection", "features": bf}, open(os.path.join(OUT, "boroughs.geojson"), "w"),
          separators=(",", ":"))

# city outline
json.dump({"type": "Feature", "properties": {}, "geometry": mapping(clean(city))},
          open(os.path.join(OUT, "city.geojson"), "w"), separators=(",", ":"))

# ---- public places from OpenStreetMap ----
CAT = {"school": "Education", "college": "Education", "university": "Education", "library": "Education",
       "hospital": "Health", "clinic": "Health", "police": "Safety", "fire_station": "Safety",
       "post_office": "Civic", "townhall": "Civic", "marketplace": "Market", "park": "Park"}
pts, polys = [], [(n, g) for n, g in wards.items()] + [(142, joka)]
for e in json.load(open(os.path.join(SRC, "osm_pois.json")))["elements"]:
    t = e.get("tags", {})
    kind = t.get("amenity") or t.get("leisure")
    c = e.get("center") or ({"lat": e["lat"], "lon": e["lon"]} if "lat" in e else None)
    if not c or kind not in CAT:
        continue
    p = Point(c["lon"], c["lat"])
    w = next((n for n, g in polys if g.contains(p)), None)
    if w is None:
        continue
    pts.append({"type": "Feature", "properties": {"kind": kind, "cat": CAT[kind], "name": t.get("name", ""),
                "ward": w}, "geometry": {"type": "Point", "coordinates": [round(c["lon"], 6), round(c["lat"], 6)]}})
json.dump({"type": "FeatureCollection", "features": pts}, open(os.path.join(OUT, "places.geojson"), "w"),
          separators=(",", ":"))
report["places"] = len(pts)

# ---- CSV ----
with open(os.path.join(OUT, "wards144.csv"), "w", newline="") as fh:
    w = csv.writer(fh)
    w.writerow(["ward", "borough", "area_km2", "population_2011", "density_per_km2", "literacy_pct", "women_per_1000_men", "note"])
    for f in out:
        p = f["properties"]
        w.writerow([p["label"], p["borough"], p["area_km2"], p.get("pop", ""), p.get("density", ""), p.get("literacy", ""), p.get("sexratio", ""),
                    "Joka: wards 142, 143 and 144 shown together" if p.get("joka") else ""])

# ---- the notified 209-ward schedule (text) ----
sched = json.load(open(os.path.join(os.path.dirname(__file__), "wards_schedule.json")))
json.dump({k: v["raw"] for k, v in sched.items()}, open(os.path.join(OUT, "schedule209.json"), "w"),
          ensure_ascii=False, separators=(",", ":"))

for fn in sorted(os.listdir(OUT)):
    report[fn] = f"{os.path.getsize(os.path.join(OUT, fn)) / 1024:.0f} KB"
print(json.dumps(report, indent=1))
