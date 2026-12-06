"""Kolkata city model from full-detail OpenStreetMap, filled in with machine-traced buildings and satellite heights where
the open map has none (tools/ext_buildings.py): buildings, roads, fire stations and wards, in metres (UTM 45N).

Writes model/*.npz and data/*.geojson used by the simulations and the viewer.
"""
import collections, glob, json, math, os, re
import numpy as np
from pyproj import Transformer
from shapely import Polygon, MultiPolygon, LineString, Point, STRtree, polygonize, unary_union, make_valid, transform
from shapely.geometry import shape, mapping

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OSM = os.path.join(ROOT, "cache", "osm")
WARDS = os.path.join(ROOT, "docs", "data", "wards144.geojson")
MODEL = os.path.join(ROOT, "model"); os.makedirs(MODEL, exist_ok=True)
TO_M = Transformer.from_crs(4326, 32645, always_xy=True)
TO_LL = Transformer.from_crs(32645, 4326, always_xy=True)
m = lambda g: transform(g, lambda xy: np.column_stack(TO_M.transform(xy[:, 0], xy[:, 1])))

# wards, in metres
wards = json.load(open(WARDS))["features"]
wgeo = [m(shape(w["geometry"])) for w in wards]
wno = [w["properties"]["ward"] for w in wards]
city = unary_union(wgeo)
city_zone = city.buffer(150)

def num(v):
    """A tag value as a number: "12", "5.5m" and "12 m" read as metres; lists such as "2, 4, 6" give their largest value."""
    vals = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", str(v))]
    return max(vals) if vals else None


def real_height(t):
    """Height in metres from the building's own tags only (height, or floors x 3.2 m plus roof floors); None when unmapped."""
    h = num(t.get("height") or t.get("building:height") or "")
    if h: return h
    lv = num(t.get("building:levels") or "")
    if lv: return lv * 3.2 + (num(t.get("roof:levels") or "") or 0) * 1.6
    return None


# buildings: closed ways and multipolygon relations; the 4x4 requests overlap, so keep each OSM object once
seen, blds = set(), []
for path in sorted(glob.glob(os.path.join(OSM, "b_*.json"))):
    for el in json.load(open(path))["elements"]:
        key = (el["type"], el["id"])
        if el["type"] == "relation" and not el.get("members"): continue   # an outline-less copy; the full one is in b_rel.json
        if key in seen: continue
        seen.add(key)
        try:
            if el["type"] == "way":
                pts = [(p["lon"], p["lat"]) for p in el["geometry"]]
                if len(pts) < 4 or pts[0] != pts[-1]: continue
                g = Polygon(pts)
            else:
                outer = [LineString([(p["lon"], p["lat"]) for p in mb["geometry"]]) for mb in el.get("members", []) if mb.get("role") != "inner" and mb.get("geometry")]
                inner = [LineString([(p["lon"], p["lat"]) for p in mb["geometry"]]) for mb in el.get("members", []) if mb.get("role") == "inner" and mb.get("geometry")]
                o = unary_union(list(polygonize(outer).geoms)); i = unary_union(list(polygonize(inner).geoms)) if inner else None
                g = o.difference(i) if i is not None and not i.is_empty else o
            g = make_valid(g)
            if g.is_empty or g.area == 0: continue
        except Exception:
            continue
        t = el.get("tags", {})
        height = real_height(t)
        blds.append({"id": f'{el["type"][0]}{el["id"]}', "g": m(g), "h": height, "kind": t.get("building", "yes"), "name": t.get("name", "")})

# roads: every OSM way with a highway tag, as metre polylines
d = json.load(open(os.path.join(OSM, "roads_topo.json")))
node = {e["id"]: (e["lon"], e["lat"]) for e in d["elements"] if e["type"] == "node"}
roads = []
for e in d["elements"]:
    if e["type"] != "way" or "highway" not in e.get("tags", {}): continue
    ll = np.array([node[n] for n in e["nodes"] if n in node])
    if len(ll) < 2: continue
    xy = np.column_stack(TO_M.transform(ll[:, 0], ll[:, 1]))
    t = e["tags"]
    roads.append({"id": e["id"], "xy": xy, "nodes": e["nodes"], "hw": t["highway"], "name": t.get("name", ""),
                  "oneway": t.get("oneway", "no"), "width": t.get("width"), "service": t.get("service", "")})

# machine-traced buildings (Google Open Buildings, then Microsoft) only where OpenStreetMap has none
from ext_buildings import add_machine_buildings, assign_heights   # noqa: E402
blds, ext_report = add_machine_buildings(blds, roads, city_zone, m)
height_report = assign_heights(blds)

blds = [b for b in blds if b["g"].intersects(city_zone)]
btree = STRtree([b["g"].representative_point() for b in blds])
wtree = STRtree(wgeo)
pts = [b["g"].representative_point() for b in blds]
pi, wi = wtree.query(pts, predicate="within")
bward = np.full(len(blds), -1); bward[pi] = np.array(wno)[wi]

# every wall segment of every building (outer and inner rings), for the clear-width engine
def rings(g):
    for p in (g.geoms if hasattr(g, "geoms") else [g]):
        if isinstance(p, Polygon):
            yield np.asarray(p.exterior.coords); yield from (np.asarray(r.coords) for r in p.interiors)
        elif hasattr(p, "geoms"):
            for q in p.geoms:
                if isinstance(q, Polygon): yield from rings(q)
segs = [np.hstack([r[:-1], r[1:]]) for b in blds for r in rings(b["g"]) if len(r) > 1]
edges = np.vstack(segs)

# fire stations (OSM points and buildings), deduplicated within 80 m
fs = []
for el in json.load(open(os.path.join(OSM, "fire.json")))["elements"]:
    c = (el["lon"], el["lat"]) if el["type"] == "node" else (el["center"]["lon"], el["center"]["lat"])
    xy = TO_M.transform(*c); t = el.get("tags", {})
    if all(math.dist(xy, s["xy"]) > 80 for s in fs):
        fs.append({"xy": xy, "name": t.get("name") or t.get("name:en") or "Fire station", "osm": f'{el["type"]}/{el["id"]}'})
fs = [s for s in fs if city.buffer(3000).contains(Point(s["xy"]))]
for s in fs: s["src"] = "osm"
# stations not yet on OpenStreetMap, from Overture Maps places and cross-checked (tools/fire_stations_listed.csv: a second
# source, the point on the street of its address, inside the wards); skipped when within 150 m of a mapped station
import csv   # noqa: E402
for r in csv.DictReader(open(os.path.join(ROOT, "tools", "fire_stations_listed.csv"))):
    xy = TO_M.transform(float(r["lon"]), float(r["lat"]))
    if all(math.dist(xy, s["xy"]) > 150 for s in fs):
        fs.append({"xy": xy, "name": r["name"], "osm": "", "src": "listed", "source": "Overture Maps places " + r["overture_id"] + "; " + r["second_source"]})

np.savez_compressed(os.path.join(MODEL, "walls.npz"), edges=edges)
json.dump([{"id": r["id"], "nodes": r["nodes"], "hw": r["hw"], "name": r["name"], "oneway": r["oneway"], "width": r["width"], "service": r["service"],
            "xy": np.round(r["xy"], 2).tolist()} for r in roads], open(os.path.join(MODEL, "roads.json"), "w"))
json.dump([{"id": b["id"], "ward": int(w), "h": b["h"], "hs": b.get("hs", "none"), "src": b.get("src", "osm"), "kind": b["kind"], "name": b["name"],
            "xy": [np.round(np.asarray(r)[:, :2], 2).tolist() for r in rings(b["g"])]} for b, w in zip(blds, bward)], open(os.path.join(MODEL, "buildings.json"), "w"))
json.dump(fs, open(os.path.join(MODEL, "fire_stations.json"), "w"), indent=1)
def osm_date():
    """The date of the OpenStreetMap data, as Overpass stamps it in the first building file (the first 1 kB is enough)."""
    import re
    m = re.search(r'"timestamp_osm_base":\s*"(\d{4}-\d\d-\d\d)', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache", "osm", "b_0_0.json")).read(1024))
    return m.group(1) if m else None


area = sum(b["g"].area for b in blds)
inside = bward >= 0
summary = {"osm_snapshot": osm_date(), "buildings": int(inside.sum()), "buildings_near_city_edge": int((~inside).sum()),
           "footprint_km2": round(area / 1e6, 2), "city_km2": round(city.area / 1e6, 1), "wall_segments": int(len(edges)),
           "roads": len(roads), "road_km": round(sum(LineString(r["xy"]).length for r in roads) / 1000, 1),
           "roads_with_width_tag": sum(1 for r in roads if r["width"]),
           "buildings_with_height": sum(1 for b in blds if b["h"]),
           "buildings_by_source": dict(collections.Counter(b.get("src", "osm") for b, w in zip(blds, bward) if w >= 0)),
           "heights_by_source": dict(collections.Counter(b.get("hs", "none") for b, w in zip(blds, bward) if w >= 0)),
           "machine_buildings": ext_report, "heights": height_report,
           "fire_stations": len(fs), "fire_station_names": [s["name"] for s in fs],
           "wards_without_buildings": sorted(set(wno) - set(bward[inside].tolist())),
           "buildings_per_ward_min_max": [int(x) for x in (min(collections.Counter(bward[inside]).values()), max(collections.Counter(bward[inside]).values()))]}
json.dump(summary, open(os.path.join(MODEL, "summary.json"), "w"), indent=1)
print(json.dumps(summary, indent=1))
