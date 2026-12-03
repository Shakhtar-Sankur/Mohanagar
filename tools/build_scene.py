"""Trees and water glints for the 3D scene.

Trees: every tree OpenStreetMap maps individually, at its real position, plus trees spread evenly through mapped woods
(every 9 m) and parks and gardens (every 24 m) to show the green areas. Spread trees are placed on a jittered grid,
never on a building or in water. Water glints: points inside mapped water bodies that shimmer in the viewer.
Writes docs/data/trees.bin.gz and docs/data/glints.geojson.gz.
"""
import gzip, json, math, os, struct
import numpy as np
from pyproj import Transformer
from shapely import Polygon, LineString, STRtree, polygonize, unary_union, make_valid, transform, points, contains_xy
from shapely.geometry import shape

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OSM = os.path.join(ROOT, "cache", "osm"); WEB = os.path.join(ROOT, "docs", "data")
TO_M = Transformer.from_crs(4326, 32645, always_xy=True); TO_LL = Transformer.from_crs(32645, 4326, always_xy=True)
O = (88.24, 22.42)
m = lambda g: transform(g, lambda xy: np.column_stack(TO_M.transform(xy[:, 0], xy[:, 1])))
wards = json.load(open(os.path.join(ROOT, "..", "kolkata-ward-map", "data", "wards144.geojson")))["features"]
zone = unary_union([m(shape(w["geometry"])) for w in wards]).buffer(300)


def polys(path, keep):
    out = []
    for el in json.load(open(os.path.join(OSM, path)))["elements"]:
        t = el.get("tags", {})
        if not keep(t): continue
        try:
            if el["type"] == "way":
                pts = [(p["lon"], p["lat"]) for p in el.get("geometry", []) if p]
                if len(pts) < 4: continue
                g = Polygon(pts) if pts[0] == pts[-1] else None
            else:
                outer = [LineString([(p["lon"], p["lat"]) for p in mb["geometry"] if p]) for mb in el.get("members", []) if mb.get("role") != "inner" and mb.get("geometry")]
                inner = [LineString([(p["lon"], p["lat"]) for p in mb["geometry"] if p]) for mb in el.get("members", []) if mb.get("role") == "inner" and mb.get("geometry")]
                g = unary_union(list(polygonize(outer).geoms))
                if inner: g = g.difference(unary_union(list(polygonize(inner).geoms)))
            if g is None or g.is_empty: continue
            g = make_valid(m(g)).intersection(zone)
            if not g.is_empty and g.area > 20: out.append((g, t))
        except Exception:
            continue
    return out

water = polys("water.json", lambda t: True)
waterU = unary_union([g for g, _ in water])
woods = polys("green.json", lambda t: t.get("natural") in ("wood", "scrub") or t.get("landuse") in ("forest", "orchard"))
parks = polys("green.json", lambda t: t.get("leisure") in ("park", "garden"))

blds = json.load(open(os.path.join(ROOT, "model", "buildings.json")))
bp = []
for b in blds:
    try: bp.append(Polygon(b["xy"][0], b["xy"][1:]))
    except Exception: bp.append(Polygon(b["xy"][0]))
btree = STRtree([p.buffer(1.5) for p in bp])

rng = np.random.default_rng(7)
def spread(areas, step):
    xs, ys = [], []
    for g, _ in areas:
        x0, y0, x1, y1 = g.bounds
        gx, gy = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step))
        px = gx.ravel() + rng.uniform(-step * .35, step * .35, gx.size); py = gy.ravel() + rng.uniform(-step * .35, step * .35, gy.size)
        ok = contains_xy(g, px, py); xs.append(px[ok]); ys.append(py[ok])
    if not xs: return np.empty(0), np.empty(0)
    x, y = np.concatenate(xs), np.concatenate(ys)
    ok = ~contains_xy(waterU, x, y)
    hit, _ = btree.query(points(x, y), predicate="within"); ok[hit] = False
    return x[ok], y[ok]

tx, ty, th, tk = [], [], [], []
for el in json.load(open(os.path.join(OSM, "trees.json")))["elements"]:
    x, y = TO_M.transform(el["lon"], el["lat"])
    if not zone.contains(points(x, y)): continue
    try: h = float(str(el.get("tags", {}).get("height", "")).replace("m", "").strip())
    except ValueError: h = 0
    tx.append(x); ty.append(y); th.append(h or 0); tk.append(0)
for kind, areas, step in ((1, woods, 9.0), (2, parks, 24.0)):
    x, y = spread(areas, step)
    tx += list(x); ty += list(y); th += [0] * len(x); tk += [kind] * len(x)
tx, ty, th, tk = map(np.array, (tx, ty, th, tk))
# sizes for trees without a mapped height: 7-14 m, drawn from a fixed seed so the scene is the same on every load
th = np.where(th > 0, th, rng.uniform(7, 14, len(th)))
lon, lat = TO_LL.transform(tx, ty)
with gzip.GzipFile(os.path.join(WEB, "trees.bin.gz"), "wb", compresslevel=9, mtime=0) as fh:
    fh.write(struct.pack("<I", len(tx)))
    fh.write(np.column_stack([np.asarray(lon) - O[0], np.asarray(lat) - O[1]]).astype(np.float32).tobytes())
    fh.write(np.clip(th, 1, 60).astype(np.uint8).tobytes()); fh.write(tk.astype(np.uint8).tobytes())

# glints: about one per 900 m2 of water, at most 30,000
gx, gy = [], []
area = sum(g.area for g, _ in water); step = max(30.0, math.sqrt(area / 30000))
for g, _ in water:
    x0, y0, x1, y1 = g.bounds
    xx, yy = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step))
    px = xx.ravel() + rng.uniform(-step / 2, step / 2, xx.size); py = yy.ravel() + rng.uniform(-step / 2, step / 2, yy.size)
    ok = contains_xy(g, px, py); gx += list(px[ok]); gy += list(py[ok])
glon, glat = TO_LL.transform(np.array(gx), np.array(gy))
feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(a, 6), round(b, 6)]},
          "properties": {"ph": round(float(p), 2), "s": round(float(s), 2)}}
         for a, b, p, s in zip(glon, glat, rng.uniform(0, 6.283, len(gx)), rng.uniform(0.6, 1.4, len(gx)))]
with gzip.GzipFile(os.path.join(WEB, "glints.geojson.gz"), "wb", compresslevel=9, mtime=0) as fh:
    fh.write(json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")).encode())
summary = {"trees_mapped": int((tk == 0).sum()), "trees_in_woods": int((tk == 1).sum()), "trees_in_parks": int((tk == 2).sum()),
           "water_bodies": len(water), "water_km2": round(area / 1e6, 2), "glints": len(feats), "woods": len(woods), "parks": len(parks)}
json.dump(summary, open(os.path.join(WEB, "scene.json"), "w"), indent=1)
print(json.dumps(summary))
