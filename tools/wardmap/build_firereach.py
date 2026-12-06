"""Fire Reach and mapped-city facts for every ward, from Mohanagar (https://github.com/Shakhtar-Sankur/Mohanagar).

Run Mohanagar's pipeline first (its README, "Rebuild"); this script now lives in Mohanagar (tools/wardmap/).
Writes docs/data/firereach.json (read by the Wards module through import_wards.py) and docs/data/firereach.csv (a download).

Per ward: buildings on the open map and how many have a mapped height; for each vehicle (fire engine, small tender,
fire bike) the buildings needing a 30-90 m hose run, those beyond 90 m, the typical (median) drive from the nearest
mapped fire station and the lanes too narrow for it; the typical distance to mapped water; mapped parks and water area.
Wards 142-144 are one area here, as on the map.
"""
import csv, gzip, json, os, sys
import numpy as np
from shapely import STRtree, points, unary_union
from shapely.geometry import shape

HERE = os.path.dirname(os.path.abspath(__file__))
MH = os.path.join(HERE, "..", ".."); ROOT = os.path.join(MH, "docs"); sys.path.insert(0, os.path.join(MH, "tools"))
from osm_shapes import TO_M, polys, m   # noqa: E402  (Mohanagar's own reader, so the shapes match its model)

wards = json.load(open(os.path.join(ROOT, "data", "wards144.geojson")))["features"]
wid = [f["properties"]["ward"] for f in wards]
wgeo = [m(shape(f["geometry"])) for f in wards]
veh = json.load(open(os.path.join(MH, "docs", "data", "vehicles.json")))
blds = json.load(open(os.path.join(MH, "model", "buildings.json")))
nb = {w: 0 for w in wid}; nh = {w: 0 for w in wid}; nai = {w: 0 for w in wid}; nsat = {w: 0 for w in wid}
for b in blds:
    if b["ward"] in nb:
        nb[b["ward"]] += 1; nh[b["ward"]] += 1 if b.get("hs") == "osm" else 0
        nai[b["ward"]] += 1 if b.get("src", "osm") != "osm" else 0; nsat[b["ward"]] += 1 if b.get("hs") == "satellite" else 0

# mapped street length per km2: where most buildings are machine-traced and the open map's streets are thinner than the
# city's typical ward, missing lanes may make hose runs look longer than they are, so the ward is flagged and not ranked
from shapely import LineString, STRtree, intersection, length
road_lines = np.array([LineString(r["xy"]) for r in json.load(open(os.path.join(MH, "model", "roads.json")))], dtype=object)
rtree = STRtree(road_lines)
street = {w: float(length(intersection(road_lines[rtree.query(g, predicate="intersects")], g)).sum()) / 1000 / (g.area / 1e6) for w, g in zip(wid, wgeo)}
street_median = float(np.median(list(street.values())))

# lanes too narrow for each vehicle, counted in the ward that holds the lane's middle point
lanes = json.loads(gzip.open(os.path.join(MH, "docs", "data", "lanes.geojson.gz")).read())["features"]
mid = []
for f in lanes:
    c = f["geometry"]["coordinates"]; x, y = TO_M.transform(*c[len(c) // 2]); mid.append((x, y))
mid = points(np.array(mid)); tree = STRtree(wgeo)
li, wi = tree.query(mid, predicate="within")
lane_ward = np.full(len(lanes), -1); lane_ward[li] = np.array(wid)[wi]
lw = np.array([f["properties"]["w"] for f in lanes])
NEED = {v["key"]: v["needs_m"] for v in veh["assumptions"]["vehicles"]}

green = unary_union([g for g, _ in polys("green.json", lambda t: t.get("leisure") in ("park", "garden") or t.get("natural") in ("wood", "scrub") or t.get("landuse") in ("forest", "orchard"))])
water = unary_union([g for g, _ in polys("water.json", lambda t: t.get("water") != "wastewater")])

out, rows = {}, []
for w, g in zip(wid, wgeo):
    k = str(w); r = {"buildings": nb[w], "heights": nh[w], "per_km2": round(nb[w] / (g.area / 1e6)),
                     "machine": nai[w], "sat_heights": nsat[w], "street_km_per_km2": round(street[w], 1)}
    r["streets_thin"] = bool(nai[w] > nb[w] / 2 and street[w] < street_median)
    for v, need in NEED.items():
        d = veh["vehicles"][v]["wards"].get(k)
        r[v] = [d[1], d[2], d[3], int(((lane_ward == w) & (lw < need)).sum())] if d else None   # long hose, beyond 90 m, drive, narrow lanes
    wa = veh["water"]["wards"].get(k)
    r["water_m"] = int(wa[0]) if wa else None
    r["green_ha"] = round(g.intersection(green).area / 1e4, 1); r["water_ha"] = round(g.intersection(water).area / 1e4, 1)
    c = g.representative_point(); r["at"] = [round(v, 5) for v in __import__("pyproj").Transformer.from_crs(32645, 4326, always_xy=True).transform(c.x, c.y)]
    out[k] = r
    e = r["engine"] or [None] * 4
    rows.append([w if w != 142 else "142-144", r["buildings"], r["per_km2"], r["heights"], *(x for v in NEED for x in (r[v] or [None] * 4)),
                 r["water_m"], r["green_ha"], r["water_ha"], r["machine"], r["sat_heights"], r["street_km_per_km2"], int(r["streets_thin"])])

# rank: share of buildings an engine cannot reach within 30 m (rank 1 = the hardest to reach)
share = {k: (v["engine"][0] + v["engine"][1]) / v["buildings"] for k, v in out.items() if v["engine"] and v["buildings"] >= 200 and not v["streets_thin"]}
for i, k in enumerate(sorted(share, key=lambda k: -share[k])): out[k]["rank"] = i + 1
snap = os.path.join(ROOT, "data", "snapshot.json")
osm_day = json.load(open(snap))["osm"][:10] if os.path.exists(snap) else "2026-12-02"
meta = {"osm_snapshot": osm_day, "source": f"Mohanagar Fire Reach: OpenStreetMap snapshot {osm_day}, filled in with Google Open Buildings and Microsoft Building Footprints; heights from Google Open Buildings 2.5D (2023)",
        "ranked": len(share), "min_buildings_for_rank": 200, "street_km_per_km2_median": round(street_median, 1),
        "thin_rule": "not ranked where more than half the buildings are machine-traced and mapped streets are below the median ward's density",
        "vehicles": veh["assumptions"]["vehicles"], "stations": veh["assumptions"]["stations"], "hydrants": veh["assumptions"]["hydrants"]}
json.dump({"meta": meta, "wards": out}, open(os.path.join(ROOT, "data", "firereach.json"), "w"), separators=(",", ":"))
with open(os.path.join(ROOT, "data", "firereach.csv"), "w", newline="") as fh:
    cw = csv.writer(fh)
    cw.writerow(["ward", "buildings", "buildings_per_km2", "buildings_with_mapped_height",
                 *(f"{v}_{c}" for v in NEED for c in ("hose_30_90m", "hose_over_90m", "drive_median_min", "lanes_too_narrow")),
                 "water_median_m", "parks_woods_ha", "water_ha", "buildings_machine_traced", "buildings_with_satellite_height",
                 "street_km_per_km2", "streets_thinly_mapped"])
    cw.writerows(rows)
print(len(out), "wards;", len(share), "ranked; lanes placed", int((lane_ward >= 0).sum()), "of", len(lanes))
top = sorted(share, key=lambda k: -share[k])[:8]
print("hardest to reach:", [(k, round(share[k] * 100, 1), out[k]["buildings"]) for k in top])
print("least mapped:", sorted(((v["per_km2"], k) for k, v in out.items()))[:6])
print("streets thinly mapped:", sorted((int(k) for k, v in out.items() if v["streets_thin"])), "median street km/km2", round(street_median, 1))
