"""Fire Reach: for every building in Kolkata, can a fire engine get near it, how long is the drive from the nearest
fire station, and how much hose is needed from the last point the engine can reach.

Assumptions (all stated in the output, all easy to change):
  * a standard fire engine is 2.5 m wide and needs 3.0 m of clear width to pass; 3.0-3.5 m is "tight";
  * a lane is only marked too narrow where two measuring points in a row (4 m of lane) are narrow, so a single
    mapping glitch does not close a street;
  * driving speeds by road type are set below; one-way rules are not applied to fire engines;
  * fire stations are those mapped in OpenStreetMap; the official list is larger, so drive times are upper bounds.
"""
import heapq, json, math, os, collections
import numpy as np
from scipy.spatial import cKDTree
from shapely import Polygon, points, distance
from pyproj import Transformer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MODEL = os.path.join(ROOT, "model"); OUT = os.path.join(ROOT, "data"); os.makedirs(OUT, exist_ok=True)
ENGINE_W, PASS_W, TIGHT_W = 2.5, 3.0, 3.5
SPEED = {"motorway": 35, "trunk": 25, "primary": 20, "secondary": 18, "tertiary": 15, "unclassified": 12, "residential": 12,
         "living_street": 8, "service": 10, "road": 10, "track": 8}
SPEED.update({k + "_link": v for k, v in list(SPEED.items())})
HOSE = (30, 90)  # metres: within easy reach / needs a long hose run / beyond that
TO_LL = Transformer.from_crs(32645, 4326, always_xy=True)

roads = json.load(open(os.path.join(MODEL, "roads.json")))
cl = np.load(os.path.join(MODEL, "clearance.npz"))
road_of, width = cl["road"], cl["width"]

# narrowest clear width per road, needing two narrow points in a row
narrow = collections.defaultdict(lambda: np.inf)
order = np.argsort(road_of, kind="stable")
r_sorted, w_sorted = road_of[order], width[order]
bounds = np.flatnonzero(np.diff(r_sorted)) + 1
for grp_r, grp_w in zip(np.split(r_sorted, bounds), np.split(w_sorted, bounds)):
    w = np.where(np.isnan(grp_w), np.inf, grp_w)
    pair = np.maximum(w[:-1], w[1:]) if len(w) > 1 else w
    narrow[int(grp_r[0])] = float(pair.min())

# graph of drivable roads
nodes = {}; adj = collections.defaultdict(list); road_state = {}
def nid(n):
    if n not in nodes: nodes[n] = len(nodes)
    return nodes[n]
xy_of = {}
for k, r in enumerate(roads):
    hw = r["hw"]
    if hw not in SPEED: continue
    w = narrow.get(k, np.inf)
    state = "pass" if w >= TIGHT_W else "tight" if w >= PASS_W else "narrow"
    road_state[k] = (state, w)
    if state == "narrow": continue
    xy = np.asarray(r["xy"]); v = SPEED[hw] / 3.6
    ids = [nid(n) for n in r["nodes"][:len(xy)]]
    for a, b, p, q in zip(ids[:-1], ids[1:], xy[:-1], xy[1:]):
        t = math.dist(p, q) / v
        adj[a].append((b, t)); adj[b].append((a, t)); xy_of[a] = p; xy_of[b] = q
node_xy = np.array([xy_of.get(i, (np.nan, np.nan)) for i in range(len(nodes))])
ok = ~np.isnan(node_xy[:, 0])
kd_nodes = cKDTree(node_xy[ok]); node_ids = np.flatnonzero(ok)

stations = json.load(open(os.path.join(MODEL, "fire_stations.json")))
dist = np.full(len(nodes), np.inf); src = np.full(len(nodes), -1); pq = []
for s_i, s in enumerate(stations):
    _, j = kd_nodes.query(s["xy"]); n0 = node_ids[j]
    dist[n0] = 0; src[n0] = s_i; heapq.heappush(pq, (0.0, n0))
while pq:
    d0, a = heapq.heappop(pq)
    if d0 > dist[a]: continue
    for b, t in adj[a]:
        if d0 + t < dist[b]: dist[b] = d0 + t; src[b] = src[a]; heapq.heappush(pq, (d0 + t, b))

# points every 5 m along every reachable street, each with its drive time (from whichever end is quicker)
px, py, pt, ps = [], [], [], []
for a_, nb in adj.items():
    for b_, t in nb:
        if a_ > b_ or not (np.isfinite(dist[a_]) or np.isfinite(dist[b_])): continue
        p, q = node_xy[a_], node_xy[b_]; L = math.dist(p, q); n = max(2, int(L // 5) + 2)
        f = np.linspace(0, 1, n)
        px.append(p[0] + f * (q[0] - p[0])); py.append(p[1] + f * (q[1] - p[1]))
        pt.append(np.minimum(dist[a_] + f * t, dist[b_] + (1 - f) * t))
        ps.append(np.where(dist[a_] + f * t <= dist[b_] + (1 - f) * t, src[a_], src[b_]))
px, py, pt, ps = map(np.concatenate, (px, py, pt, ps))
kd_reach = cKDTree(np.column_stack([px, py]))
blds = json.load(open(os.path.join(MODEL, "buildings.json")))
polys = []
for b in blds:
    try: polys.append(Polygon(b["xy"][0], b["xy"][1:]))
    except Exception: polys.append(Polygon(b["xy"][0]))
cent = np.array([[p.representative_point().x, p.representative_point().y] for p in polys])
_, j = kd_reach.query(cent, k=8)                         # eight nearest street points the engine can reach
hose = np.array(distance(np.array(polys)[:, None], points(px[j], py[j])))   # building wall to street point, metres
best = hose.argmin(1); r_ = np.arange(len(polys))
hose_m = hose[r_, best]; at = j[r_, best]
drive_min = pt[at] / 60; station = ps[at]

feats, per_ward = [], collections.defaultdict(list)
for i, b in enumerate(blds):
    if b["ward"] < 0: continue
    band = 0 if hose_m[i] <= HOSE[0] else 1 if hose_m[i] <= HOSE[1] else 2
    per_ward[b["ward"]].append((band, drive_min[i]))
    ring = np.asarray(b["xy"][0]); lon, lat = TO_LL.transform(ring[:, 0], ring[:, 1])
    feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [np.round(np.column_stack([lon, lat]), 6).tolist()]},
                  "properties": {"w": b["ward"], "h": b["h"], "hose": round(float(hose_m[i]), 1), "band": band,
                                 "drive": round(float(drive_min[i]), 1), "st": int(station[i])}})
json.dump({"type": "FeatureCollection", "features": feats}, open(os.path.join(OUT, "fire_buildings.geojson"), "w"), separators=(",", ":"))

lanes = []
for k, (state, w) in road_state.items():
    if state == "pass": continue
    xy = np.asarray(roads[k]["xy"]); lon, lat = TO_LL.transform(xy[:, 0], xy[:, 1])
    lanes.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": np.round(np.column_stack([lon, lat]), 6).tolist()},
                  "properties": {"state": state, "w": round(w, 2), "name": roads[k]["name"], "hw": roads[k]["hw"]}})
json.dump({"type": "FeatureCollection", "features": lanes}, open(os.path.join(OUT, "fire_lanes.geojson"), "w"), separators=(",", ":"))
json.dump({"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": list(map(lambda v: round(v, 6), TO_LL.transform(*s["xy"])))},
            "properties": {"name": s["name"], "osm": s["osm"]}} for s in stations]}, open(os.path.join(OUT, "fire_stations.geojson"), "w"))

wards = {}
for w, rows in sorted(per_ward.items()):
    bands = collections.Counter(r[0] for r in rows); dm = np.array([r[1] for r in rows])
    wards[w] = {"buildings": len(rows), "easy": bands[0], "long_hose": bands[1], "beyond": bands[2],
                "drive_median_min": round(float(np.median(dm)), 1), "drive_p90_min": round(float(np.quantile(dm, .9)), 1)}
json.dump(wards, open(os.path.join(OUT, "fire_wards.json"), "w"), indent=0)
states = collections.Counter(s for s, _ in road_state.values())
inside = [b for b in range(len(blds)) if blds[b]["ward"] >= 0]
summary = {"assumptions": {"engine_width_m": ENGINE_W, "pass_width_m": PASS_W, "tight_below_m": TIGHT_W, "speeds_kmh": SPEED,
                           "hose_bands_m": HOSE, "stations": "OpenStreetMap only (" + str(len(stations)) + ")"},
           "drivable_roads": len(road_state), "roads_pass": states["pass"], "roads_tight": states["tight"], "roads_too_narrow": states["narrow"],
           "buildings": len(inside),
           "buildings_easy": int(sum(hose_m[i] <= HOSE[0] for i in inside)),
           "buildings_long_hose": int(sum(HOSE[0] < hose_m[i] <= HOSE[1] for i in inside)),
           "buildings_beyond_long_hose": int(sum(hose_m[i] > HOSE[1] for i in inside)),
           "drive_median_min": round(float(np.median(drive_min[inside])), 1), "drive_p90_min": round(float(np.quantile(drive_min[inside], .9)), 1)}
json.dump(summary, open(os.path.join(OUT, "fire_summary.json"), "w"), indent=1)
print(json.dumps(summary, indent=1))
worst = sorted(wards.items(), key=lambda kv: -(kv[1]["beyond"] + kv[1]["long_hose"]) / max(kv[1]["buildings"], 1))[:8]
for w, v in worst: print("ward", w, v)

# ---------- exports for the 3D viewer ----------
# 1. the drivable street graph (too-narrow lanes already removed), for routing a fire engine live in the browser
import struct
WEB = os.path.join(ROOT, "docs", "data"); os.makedirs(WEB, exist_ok=True)
used = np.flatnonzero(ok)
remap = -np.ones(len(nodes), np.int64); remap[used] = np.arange(len(used))
lon, lat = TO_LL.transform(node_xy[used, 0], node_xy[used, 1])
O = (88.24, 22.42)                                        # offsets from here keep float32 at centimetre precision
src_l, dst_l, tt_l = [], [], []
for a_, nb in adj.items():
    for b_, t in nb:
        if remap[a_] >= 0 and remap[b_] >= 0: src_l.append(remap[a_]); dst_l.append(remap[b_]); tt_l.append(t)
src_a, dst_a, tt_a = np.array(src_l), np.array(dst_l, np.uint32), np.array(tt_l, np.float32)
order_ = np.argsort(src_a, kind="stable")
start_ = np.zeros(len(used) + 1, np.uint32); start_[1:] = np.cumsum(np.bincount(src_a, minlength=len(used)))
st_nodes = []
for s in stations:
    _, j_ = kd_nodes.query(s["xy"]); st_nodes.append(int(remap[node_ids[j_]]))
with open(os.path.join(WEB, "graph.bin"), "wb") as fh:
    fh.write(struct.pack("<4I", len(used), len(dst_a), len(st_nodes), 0))
    fh.write(np.column_stack([np.asarray(lon) - O[0], np.asarray(lat) - O[1]]).astype(np.float32).tobytes())
    fh.write(start_.tobytes()); fh.write(dst_a[order_].tobytes()); fh.write(tt_a[order_].tobytes())
    fh.write(np.array(st_nodes, np.uint32).tobytes())

# 2. buildings in 16 binary chunks: outer ring (offsets), height, risk band, hose, drive, station, ward, hose end point
hx, hy = TO_LL.transform(px[at], py[at])
ids = [i for i, b in enumerate(blds) if b["ward"] >= 0]
cx_, cy_ = cent[ids, 0], cent[ids, 1]
gx_ = np.clip(((cx_ - cx_.min()) / (np.ptp(cx_) + 1) * 4).astype(int), 0, 3); gy_ = np.clip(((cy_ - cy_.min()) / (np.ptp(cy_) + 1) * 4).astype(int), 0, 3)
index = []
for c in range(16):
    sel = [ids[k] for k in np.flatnonzero(gx_ + 4 * gy_ == c)]
    if not sel: continue
    rings_, starts_ = [], [0]
    for i in sel:
        r = np.asarray(blds[i]["xy"][0])
        if np.sum(r[:-1, 0] * r[1:, 1] - r[1:, 0] * r[:-1, 1]) < 0: r = r[::-1]   # outer ring counter-clockwise, as the 3D engine expects
        lo_, la_ = TO_LL.transform(r[:, 0], r[:, 1])
        rings_.append(np.column_stack([np.asarray(lo_) - O[0], np.asarray(la_) - O[1]])); starts_.append(starts_[-1] + len(r))
    pos = np.vstack(rings_).astype(np.float32)
    h_ = np.array([blds[i]["h"] or 0 for i in sel], np.float32)
    band_ = np.array([0 if hose_m[i] <= HOSE[0] else 1 if hose_m[i] <= HOSE[1] else 2 for i in sel], np.uint8)
    fname = f"b{c:02d}.bin"
    with open(os.path.join(WEB, fname), "wb") as fh:
        fh.write(struct.pack("<2I", len(sel), len(pos)))
        fh.write(pos.tobytes()); fh.write(np.array(starts_, np.uint32).tobytes())
        fh.write(h_.tobytes()); fh.write(hose_m[sel].astype(np.float32).tobytes()); fh.write(drive_min[sel].astype(np.float32).tobytes())
        fh.write(np.column_stack([np.asarray(hx)[sel] - O[0], np.asarray(hy)[sel] - O[1]]).astype(np.float32).tobytes())
        fh.write(np.array([blds[i]["ward"] for i in sel], np.uint16).tobytes()); fh.write(band_.tobytes()); fh.write(station[sel].astype(np.uint8).tobytes())
    lo_b, la_b = TO_LL.transform([cx_[gx_ + 4 * gy_ == c].min() - 200, cx_[gx_ + 4 * gy_ == c].max() + 200], [cy_[gx_ + 4 * gy_ == c].min() - 200, cy_[gx_ + 4 * gy_ == c].max() + 200])
    index.append({"file": fname, "n": len(sel), "bbox": [round(lo_b[0], 5), round(la_b[0], 5), round(lo_b[1], 5), round(la_b[1], 5)]})
json.dump({"origin": O, "chunks": index}, open(os.path.join(WEB, "buildings.json"), "w"), indent=1)
print("graph nodes", len(used), "edges", len(dst_a), "| chunks", len(index), "buildings", sum(c["n"] for c in index))

# compress the viewer files; the browser unpacks them with DecompressionStream
import gzip, shutil
json.dump({"type": "FeatureCollection", "features": lanes}, open(os.path.join(WEB, "lanes.geojson"), "w"), separators=(",", ":"))
for f in ["graph.bin", "lanes.geojson"] + [c["file"] for c in index]:
    pth = os.path.join(WEB, f)
    with open(pth, "rb") as a, gzip.GzipFile(pth + ".gz", "wb", compresslevel=9, mtime=0) as b: shutil.copyfileobj(a, b)
    os.remove(pth)
