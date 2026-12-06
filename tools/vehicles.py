"""Fire Reach for three kinds of fire vehicle, and the nearest water source for every building.

Runs after fire_reach.py (it reads model/chunks.npz to write its files in the same building order as the viewer chunks).

Vehicles (all assumptions, stated in the output, easy to change):
  * standard fire engine: about 2.5 m wide, needs 3.0 m of clear lane; 3.0-3.5 m is tight;
  * small tender (a compact first-response vehicle): about 2.0 m wide, needs 2.5 m; 2.5-3.0 m is tight;
  * fire bike (a motorcycle with a water-mist kit): about 0.9 m wide, needs 1.5 m; 1.5-2.0 m is tight. It may also use
    footways and paths, at 8 km/h.
A lane's clear width is the narrowest of every pair of neighbouring measuring points along it (as in fire_reach.py).
Driving speeds by road type are those in fire_reach.py; one-way rules are not applied.

Water: the nearest mapped pond, lake, tank, reservoir, river or canal (wastewater excluded), and the nearest mapped fire
hydrant or emergency water tank, measured in a straight line from the building's walls. Only a dozen hydrants are mapped in
OpenStreetMap for this area, so hydrant distances are upper bounds.

Writes docs/data/graph.bin.gz (every street any vehicle may use, with its clear width), docs/data/v00..v15.bin.gz (per
building figures for the small tender, the fire bike and water), and docs/data/vehicles.json (summaries, per ward).
"""
import collections, gzip, json, math, os, struct
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shapely import Polygon, STRtree, points, distance, shortest_line, get_coordinates
from osm_shapes import ROOT, OSM, WEB, TO_M, TO_LL, O, polys

MODEL = os.path.join(ROOT, "model")
SPEED = {"motorway": 35, "trunk": 25, "primary": 20, "secondary": 18, "tertiary": 15, "unclassified": 12, "residential": 12,
         "living_street": 8, "service": 10, "road": 10, "track": 8}
SPEED.update({k + "_link": v for k, v in list(SPEED.items())})
FOOT = {"footway": 8, "path": 8, "pedestrian": 8, "cycleway": 8, "bridleway": 8}
HOSE = (30, 90)
VEHICLES = [  # key, width, needs, tight below, may use footways
    {"key": "engine", "width_m": 2.5, "needs_m": 3.0, "tight_below_m": 3.5, "footways": False},
    {"key": "tender", "width_m": 2.0, "needs_m": 2.5, "tight_below_m": 3.0, "footways": False},
    {"key": "bike",   "width_m": 0.9, "needs_m": 1.5, "tight_below_m": 2.0, "footways": True},
]

roads = json.load(open(os.path.join(MODEL, "roads.json")))
cl = np.load(os.path.join(MODEL, "clearance.npz"))
road_of, width = cl["road"], cl["width"]

# narrowest clear width per road, needing two narrow points in a row (same rule as fire_reach.py)
narrow = {}
order = np.argsort(road_of, kind="stable")
r_sorted, w_sorted = road_of[order], width[order]
bounds = np.flatnonzero(np.diff(r_sorted)) + 1
for grp_r, grp_w in zip(np.split(r_sorted, bounds), np.split(w_sorted, bounds)):
    w = np.where(np.isnan(grp_w), np.inf, grp_w)
    pair = np.maximum(w[:-1], w[1:]) if len(w) > 1 else w
    narrow[int(grp_r[0])] = float(pair.min())

# one street graph holding every segment any vehicle may use, each with its road's clear width and a footway flag
nodes = {}; xy_of = {}
ea, eb, et, ew, ef = [], [], [], [], []
def nid(n):
    if n not in nodes: nodes[n] = len(nodes)
    return nodes[n]
for k, r in enumerate(roads):
    hw = r["hw"]; foot = hw in FOOT
    if hw not in SPEED and not foot: continue
    w = narrow.get(k, np.inf)
    if w < min(v["needs_m"] for v in VEHICLES): continue
    xy = np.asarray(r["xy"]); v = (FOOT if foot else SPEED)[hw] / 3.6
    ids = [nid(n) for n in r["nodes"][:len(xy)]]
    for a, b, p, q in zip(ids[:-1], ids[1:], xy[:-1], xy[1:]):
        ea.append(a); eb.append(b); et.append(math.dist(p, q) / v); ew.append(w); ef.append(foot); xy_of[a] = p; xy_of[b] = q
ea, eb, et, ew, ef = np.array(ea), np.array(eb), np.array(et), np.array(ew), np.array(ef)
N = len(nodes)
node_xy = np.array([xy_of[i] for i in range(N)])
stations = json.load(open(os.path.join(MODEL, "fire_stations.json")))

blds = json.load(open(os.path.join(MODEL, "buildings.json")))
polys_b = []
for b in blds:
    try: polys_b.append(Polygon(b["xy"][0], b["xy"][1:]))
    except Exception: polys_b.append(Polygon(b["xy"][0]))
polys_b = np.array(polys_b, dtype=object)
cent = np.array([[p.representative_point().x, p.representative_point().y] for p in polys_b])
inside = np.array([b["ward"] >= 0 for b in blds])


def usable(v):
    return (ew >= v["needs_m"]) & (v["footways"] | ~ef)


def reach(v):
    """Drive time to every building from the nearest station, and the hose run from the last point the vehicle reaches."""
    m_ = usable(v)
    a, b, t = ea[m_], eb[m_], et[m_]
    G = csr_matrix((np.r_[t, t], (np.r_[a, b], np.r_[b, a])), shape=(N, N))
    on = np.zeros(N, bool); on[a] = True; on[b] = True
    kd = cKDTree(node_xy[on]); ids = np.flatnonzero(on)
    st_nodes = np.array([ids[kd.query(s["xy"])[1]] for s in stations])
    dist, _, src_node = dijkstra(G, directed=False, indices=st_nodes, min_only=True, return_predecessors=True)
    src = np.full(N, -1); fin = np.isfinite(dist)
    src[fin] = np.searchsorted(np.sort(st_nodes), src_node[fin]); src[fin] = np.argsort(st_nodes)[src[fin]]
    # points every 5 m along every reachable segment, with the quicker of the two ends' drive times
    keep = np.isfinite(dist[a]) | np.isfinite(dist[b]); a, b, t = a[keep], b[keep], t[keep]
    P, Q = node_xy[a], node_xy[b]; L = np.hypot(*(Q - P).T); n = np.maximum(2, (L // 5).astype(int) + 2)
    e = np.repeat(np.arange(len(a)), n); f = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n); f = f / (n[e] - 1)
    px = P[e, 0] + f * (Q[e, 0] - P[e, 0]); py = P[e, 1] + f * (Q[e, 1] - P[e, 1])
    ta = dist[a][e] + f * t[e]; tb = dist[b][e] + (1 - f) * t[e]
    pt = np.minimum(ta, tb); ps = np.where(ta <= tb, src[a][e], src[b][e])
    _, j = cKDTree(np.column_stack([px, py])).query(cent, k=8)
    hose = distance(polys_b[:, None], points(px[j], py[j]))
    best = hose.argmin(1); r_ = np.arange(len(polys_b)); at = j[r_, best]
    return {"hose": hose[r_, best], "drive": pt[at] / 60, "st": ps[at], "hx": px[at], "hy": py[at], "st_nodes": st_nodes}


R = {}
for v in VEHICLES:
    R[v["key"]] = reach(v); print(v["key"], "done")

# ---------- water ----------
water = [(g, t) for g, t in polys("water.json", lambda t: t.get("water") != "wastewater")]
wkind = np.array([2 if (t.get("water") in ("river", "canal", "oxbow") or t.get("waterway")) else 1 for _, t in water])
wtree = STRtree([g for g, _ in water])
bi, wi = wtree.query_nearest(list(polys_b), return_distance=False, all_matches=False)
w_idx = np.full(len(polys_b), -1); w_idx[bi] = wi
w_geom = np.array([g for g, _ in water], dtype=object)
w_line = shortest_line(polys_b, w_geom[w_idx]); w_end = get_coordinates(w_line).reshape(-1, 2, 2)[:, 1]
w_dist = distance(polys_b, w_geom[w_idx]); w_k = wkind[w_idx]
hy = json.load(open(os.path.join(OSM, "hydrants.json")))["elements"]
hxy = np.array([TO_M.transform(e["lon"], e["lat"]) for e in hy]); hk = np.array([3 if e["tags"].get("emergency") == "fire_hydrant" else 4 for e in hy])
_, hj = cKDTree(hxy).query(cent, k=4)
hd = distance(polys_b[:, None], points(hxy[hj, 0], hxy[hj, 1])); hb = hd.argmin(1); r_ = np.arange(len(polys_b))
h_dist = hd[r_, hb]; h_at = hj[r_, hb]
use_h = h_dist < w_dist
src_m = np.where(use_h, h_dist, w_dist); src_k = np.where(use_h, hk[h_at], w_k)
src_x = np.where(use_h, hxy[h_at, 0], w_end[:, 0]); src_y = np.where(use_h, hxy[h_at, 1], w_end[:, 1])

# ---------- the street graph for live routing in the browser ----------
remap = np.arange(N)
lon, lat = TO_LL.transform(node_xy[:, 0], node_xy[:, 1])
src_l = np.r_[ea, eb]; dst_l = np.r_[eb, ea]; tt_l = np.r_[et, et].astype(np.float32)
wd_l = np.r_[ew, ew]; wd_l = np.where(np.isfinite(wd_l), np.clip(np.floor(wd_l * 10), 0, 254), 255).astype(np.uint8)  # decimetres, 255 = open
ft_l = np.r_[ef, ef].astype(np.uint8)
o_ = np.argsort(src_l, kind="stable")
start_ = np.zeros(N + 1, np.uint32); start_[1:] = np.cumsum(np.bincount(src_l, minlength=N))
st_nodes = R["engine"]["st_nodes"]   # snapped for the standard engine, so every vehicle can leave from there
with gzip.GzipFile(os.path.join(WEB, "graph.bin.gz"), "wb", compresslevel=9, mtime=0) as fh:
    fh.write(struct.pack("<4I", N, len(dst_l), len(st_nodes), 2))          # last field: format version 2 (widths and footways)
    fh.write(np.column_stack([np.asarray(lon) - O[0], np.asarray(lat) - O[1]]).astype(np.float32).tobytes())
    fh.write(start_.tobytes()); fh.write(dst_l[o_].astype(np.uint32).tobytes()); fh.write(tt_l[o_].tobytes())
    fh.write(np.asarray(st_nodes, np.uint32).tobytes())
    fh.write(wd_l[o_].tobytes()); fh.write(ft_l[o_].tobytes())

# ---------- per building, in the same order as the viewer's building chunks ----------
chunks = np.load(os.path.join(MODEL, "chunks.npz"))
def ll(x, y):
    lo, la = TO_LL.transform(x, y); return np.column_stack([np.asarray(lo) - O[0], np.asarray(la) - O[1]]).astype(np.float32)
for name in chunks.files:
    sel = chunks[name]; c = int(name[1:])
    parts = [struct.pack("<I", len(sel))]
    for k in ("tender", "bike"):
        r = R[k]
        parts += [r["hose"][sel].astype(np.float32).tobytes(), r["drive"][sel].astype(np.float32).tobytes(), ll(r["hx"][sel], r["hy"][sel]).tobytes()]
    parts += [src_m[sel].astype(np.float32).tobytes(), ll(src_x[sel], src_y[sel]).tobytes()]
    parts += [R["tender"]["st"][sel].astype(np.uint8).tobytes(), R["bike"]["st"][sel].astype(np.uint8).tobytes(), src_k[sel].astype(np.uint8).tobytes()]
    with gzip.GzipFile(os.path.join(WEB, f"v{c:02d}.bin.gz"), "wb", compresslevel=9, mtime=0) as fh: fh.write(b"".join(parts))

# ---------- summaries ----------
ward = np.array([b["ward"] for b in blds]); I = np.flatnonzero(inside)
out = {"assumptions": {"vehicles": VEHICLES, "speeds_kmh": SPEED, "footway_speed_kmh": 8, "hose_bands_m": HOSE,
                       "stations": f"{sum(s.get('src', 'osm') == 'osm' for s in stations)} from OpenStreetMap + {sum(s.get('src') == 'listed' for s in stations)} cross-checked from Overture Maps", "hydrants": f"OpenStreetMap only ({int((hk == 3).sum())} hydrants, {int((hk == 4).sum())} water tanks)"},
       "vehicles": {}, "water": {}}
lane_roads = [(k, narrow.get(k, np.inf)) for k, r in enumerate(roads) if r["hw"] in SPEED]
for v in VEHICLES:
    r = R[v["key"]]; h = r["hose"]; d = r["drive"]
    band = np.where(h <= HOSE[0], 0, np.where(h <= HOSE[1], 1, 2))
    per = {}
    for w in np.unique(ward[I]):
        s = I[ward[I] == w]
        per[int(w)] = [len(s), int((band[s] == 1).sum()), int((band[s] == 2).sum()), round(float(np.median(d[s])), 1)]
    out["vehicles"][v["key"]] = {
        "roads_too_narrow": sum(1 for _, w in lane_roads if w < v["needs_m"]),
        "roads_tight": sum(1 for _, w in lane_roads if v["needs_m"] <= w < v["tight_below_m"]),
        "buildings": len(I), "buildings_easy": int((band[I] == 0).sum()), "buildings_long_hose": int((band[I] == 1).sum()),
        "buildings_beyond_long_hose": int((band[I] == 2).sum()),
        "drive_median_min": round(float(np.median(d[I])), 1), "drive_p90_min": round(float(np.quantile(d[I], .9)), 1),
        "wards": per}
wk = {1: "pond_or_lake", 2: "river_or_canal", 3: "hydrant", 4: "water_tank"}
out["water"] = {"water_bodies": len(water), "hydrants": int((hk == 3).sum()), "water_tanks": int((hk == 4).sum()),
                "buildings_within_100m": int((src_m[I] <= 100).sum()), "buildings_within_300m": int((src_m[I] <= 300).sum()),
                "median_m": round(float(np.median(src_m[I])), 0), "p90_m": round(float(np.quantile(src_m[I], .9)), 0),
                "nearest_kind": {wk[k]: int((src_k[I] == k).sum()) for k in wk},
                "points": [[round(e["lon"], 6), round(e["lat"], 6), int(k)] for e, k in zip(hy, hk)],
                "wards": {int(w): [round(float(np.median(src_m[I][ward[I] == w])), 0), int((src_m[I][ward[I] == w] > 300).sum())] for w in np.unique(ward[I])}}
json.dump(out, open(os.path.join(WEB, "vehicles.json"), "w"), separators=(",", ":"))
show = {k: {kk: vv for kk, vv in v.items() if kk != "wards"} for k, v in out["vehicles"].items()}
print(json.dumps(show, indent=1)); print(json.dumps({k: v for k, v in out["water"].items() if k not in ("wards", "points")}, indent=1))
# check: the standard engine here should match fire_reach.py
fs = json.load(open(os.path.join(ROOT, "data", "fire_summary.json")))
print("engine vs fire_reach:", {k: (out["vehicles"]["engine"][k], fs[k]) for k in ("buildings_easy", "buildings_long_hose", "buildings_beyond_long_hose", "drive_median_min", "roads_too_narrow", "roads_tight")})
