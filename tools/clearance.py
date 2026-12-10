"""Clear width of every road in Kolkata.

From points every 2 m along each road, one ray to the left and one to the right find the nearest building wall
(GPU engine). Clear width = left + right, capped at 30 m a side. A random sample of rays is re-measured with GEOS
(exact, double precision: a different library and a different method) to prove the GPU numbers.
Writes model/clearance.npz and model/verify.json.
"""
import json, os, sys, time
import numpy as np
from pyproj import Transformer
from shapely import Polygon, LineString, STRtree, unary_union, transform, linestrings, points, intersection, distance
from shapely.geometry import shape
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import engine_io as E

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MODEL = os.path.join(ROOT, "model")
STEP, MAXD = 2.0, 30.0
TO_M = Transformer.from_crs(4326, 32645, always_xy=True)

wards = json.load(open(os.path.join(ROOT, "docs", "data", "wards144.geojson")))["features"]
city = unary_union([transform(shape(w["geometry"]), lambda xy: np.column_stack(TO_M.transform(xy[:, 0], xy[:, 1]))) for w in wards])
zone = city.buffer(50)

roads = json.load(open(os.path.join(MODEL, "roads.json")))
edges = np.load(os.path.join(MODEL, "walls.npz"))["edges"]
blds = json.load(open(os.path.join(MODEL, "buildings.json")))
polys = []
for b in blds:
    try: polys.append(Polygon(b["xy"][0], b["xy"][1:]))
    except Exception: polys.append(Polygon(b["xy"][0]))
btree = STRtree(polys)

# sample points along every road inside the city
ox, oy, tx, ty, rid = [], [], [], [], []
for k, r in enumerate(roads):
    xy = np.asarray(r["xy"])
    if not zone.intersects(LineString(xy)): continue
    seg = np.diff(xy, axis=0); L = np.hypot(seg[:, 0], seg[:, 1]); ok = L > 0.05
    for (a, v, l) in zip(xy[:-1][ok], seg[ok], L[ok]):
        s = np.arange(STEP / 2, l, STEP) if l > STEP / 2 else np.array([l / 2])
        u = v / l
        ox.append(a[0] + s * u[0]); oy.append(a[1] + s * u[1])
        tx.append(np.full(len(s), u[0])); ty.append(np.full(len(s), u[1])); rid.append(np.full(len(s), k, np.int32))
ox, oy, tx, ty, rid = map(np.concatenate, (ox, oy, tx, ty, rid))
from shapely import contains_xy
keep = contains_xy(zone, ox, oy)
ox, oy, tx, ty, rid = ox[keep], oy[keep], tx[keep], ty[keep], rid[keep]
n = len(ox); print("sample points", n, flush=True)

# points that fall inside a mapped building (a road under an arch, or a mapping overlap), or on its outline (within
# 1 cm: a road drawn along a wall): not measured. A ray that starts on a wall finds it at "0 m" in 32-bit numbers and
# "just behind" in 64-bit ones, so the two methods would disagree by the whole width of the lane.
P = points(ox, oy)
pi, _ = btree.query(P, predicate="within")
pe, _ = btree.query(P, predicate="dwithin", distance=0.01)
inside = np.zeros(n, bool); inside[pi] = True; inside[pe] = True

rays = np.empty((2 * n, 4))
rays[0::2] = np.column_stack([ox, oy, -ty, tx])   # left
rays[1::2] = np.column_stack([ox, oy, ty, -tx])   # right
np.save(os.path.join(ROOT, "cache", "rays.npy"), rays)
t0 = time.time(); hits = np.empty(2 * n, np.float32); log = []
CH = 4_000_000
for a in range(0, 2 * n, CH):
    h, lg = E.run(edges, rays[a:a + CH], cell=8.0, max_dist=MAXD); hits[a:a + CH] = h; log.append(lg)
print("\n".join(log), "| total", round(time.time() - t0, 1), "s", flush=True)
left, right = hits[0::2], hits[1::2]
width = np.where(inside, np.nan, left + right)
np.savez_compressed(os.path.join(MODEL, "clearance.npz"), x=ox.astype(np.float32), y=oy.astype(np.float32), road=rid,
                    left=left, right=right, width=width.astype(np.float32), inside=inside)

# independent check: the same walls, double precision, exact segment maths on the CPU (GEOS finds the candidate walls)
from shapely import linestrings
rng = np.random.default_rng(2026)
pick = rng.choice(np.flatnonzero(~np.repeat(inside, 2)), 50000, replace=False)
wtree = STRtree(linestrings(edges.reshape(-1, 2, 2)))
ref = np.full(len(pick), MAXD); sinang = np.ones(len(pick)); near_rule = []   # candidates just outside the 2 mm rule
# 32-bit numbers (GPU) are spaced up to about 2 mm apart at 20 km from the grid origin, so a wall end 1-3 mm away from
# a ray is within rounding of the 2 mm rule: there the GPU and the CPU may decide "touching" differently
RULE_LO, RULE_HI = 0.001, 0.003
ref_over = np.zeros(len(pick))   # how far past a wall's end the exact (CPU) hit is: within 2 mm counts as touching
for j, i in enumerate(pick):
    near_rule.append([])
    x, y, dx, dy = rays[i]
    for e in wtree.query(LineString([(x, y), (x + dx * MAXD, y + dy * MAXD)]), predicate="dwithin", distance=0.003):
        x0, y0, x1, y1 = edges[e]; ex, ey = x1 - x0, y1 - y0; den = dx * ey - dy * ex
        if abs(den) < 1e-15: continue
        wx, wy = x0 - x, y0 - y; t = (wx * ey - wy * ex) / den; u = (wx * dy - wy * dx) / den
        eps = 0.002 / max(np.hypot(ex, ey), 1e-6)  # same rule as the GPU: passing within 2 mm of a wall's end touches it
        over = max(-u, u - 1, 0) * np.hypot(ex, ey)
        if t >= 0 and RULE_LO <= over <= RULE_HI: near_rule[j].append(t)
        if t >= 0 and -eps <= u <= 1 + eps and t < ref[j]: ref[j] = t; sinang[j] = abs(den) / np.hypot(ex, ey); ref_over[j] = over
dt = np.abs(hits[pick] - ref)
side = dt * sinang  # how far the GPU placed the wall from where it really is, measured across the wall
# a ray that passes a wall's end at 1-3 mm sits on the 2 mm rule itself: 32-bit and 64-bit rounding can decide it
# differently, either way round (the GPU touches a wall end the CPU passes, or the CPU touches one the GPU passes)
on_rule = np.array([side[j] > 0.002 and (any(abs(t - hits[pick[j]]) < 0.01 for t in near_rule[j]) or RULE_LO <= ref_over[j] <= RULE_HI)
                    for j in range(len(pick))])
v = {"rays_checked": int(len(pick)), "reference": "float64 exact segment intersection on the CPU, same walls, same 2 mm corner rule",
     "along_ray_max_m": float(dt.max()), "along_ray_within_1cm": int((dt <= 0.01).sum()),
     "wall_position_error_max_mm": float(side.max() * 1000), "wall_position_error_p99_mm": float(np.quantile(side, .99) * 1000),
     "rays_with_error_over_2mm": int((side > 0.002).sum()),
     "of_which_on_the_2mm_rule": int(on_rule.sum()),
     "agree_within_2mm": int((side <= 0.002).sum()),
     "wall_position_error_max_mm_excluding_rule_cases": float(side[~on_rule].max() * 1000),
     "note": "rays nearly parallel to a wall move far along it for a sub-millimetre shift, so agreement is measured across the wall"}
# every ray that disagrees beyond the rule, in full, so the cause can be found: where it is, what each side measured, and
# every wall within 5 cm of it up to the farther hit (how far along the ray, how far past the wall's end, the wall's ends)
from pyproj import Transformer   # noqa: E402
_ll = Transformer.from_crs(32645, 4326, always_xy=True)
dis = []
for j in np.flatnonzero((side > 0.002) & ~on_rule)[:20]:
    i = pick[j]; x, y, dx, dy = rays[i]; far = max(float(hits[i]), float(ref[j])) + 1.0
    walls = []
    for e in wtree.query(LineString([(x, y), (x + dx * far, y + dy * far)]), predicate="dwithin", distance=0.05):
        x0, y0, x1, y1 = edges[e]; ex, ey = x1 - x0, y1 - y0; den = dx * ey - dy * ex
        wx, wy = x0 - x, y0 - y
        t = (wx * ey - wy * ex) / den if abs(den) > 1e-15 else None; u = (wx * dy - wy * dx) / den if abs(den) > 1e-15 else None
        walls.append({"edge": int(e), "t_m": None if t is None else round(float(t), 4), "u": None if u is None else round(float(u), 6),
                      "past_end_mm": None if u is None else round(float(max(-u, u - 1, 0) * np.hypot(ex, ey) * 1000), 3),
                      "length_m": round(float(np.hypot(ex, ey)), 3), "ends": [round(float(c), 3) for c in (x0, y0, x1, y1)]})
    lon, lat = _ll.transform(x, y)
    dis.append({"ray": int(i), "x": round(float(x), 3), "y": round(float(y), 3), "lon": round(lon, 7), "lat": round(lat, 7),
                "dir": [round(float(dx), 6), round(float(dy), 6)], "gpu_m": round(float(hits[i]), 4), "cpu_m": round(float(ref[j]), 4),
                "cpu_past_end_mm": round(float(ref_over[j] * 1000), 3),
                "walls_near_ray": sorted(walls, key=lambda w: w["t_m"] if w["t_m"] is not None else 1e9)})
v["disagreements"] = dis
json.dump(v, open(os.path.join(MODEL, "verify.json"), "w"), indent=1)
print(json.dumps(v, indent=1))
w = width[~np.isnan(width)]
print("points", n, "inside buildings", int(inside.sum()), "| width <3 m:", int((w < 3).sum()), " 3-3.5:", int(((w >= 3) & (w < 3.5)).sum()))
