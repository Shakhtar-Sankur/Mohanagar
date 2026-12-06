"""Draft the 209 notified wards from the official Schedule II text and the OpenStreetMap network.

For each ward: match the named boundary roads, find the four corners where adjacent sides meet,
route corner to corner preferring the roads the text names for that side, close the ring, then score it.
No guessing is published: every draft carries its own measured confidence.
"""
import json, math, os, sys, collections, itertools
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shapely.geometry import Polygon, LineString, mapping, shape
from shapely.validation import make_valid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from names import norm, aliases, kind_of
from rapidfuzz import fuzz, process

HERE = os.path.dirname(os.path.abspath(__file__))
G = np.load(os.path.join(HERE, "graph", "graph.npz"))
W = json.load(open(os.path.join(HERE, "graph", "ways.json")))
SCHED = json.load(open(os.path.join(HERE, "wards_schedule.json")))
nodes, eu, ev, elen, eway = G["nodes"], G["eu"], G["ev"], G["elen"], G["eway"]
gstart, glen, gpts = G["gstart"], G["glen"], G["gpts"]
N, E = len(nodes), len(eu)
K = 111320.0; COS = math.cos(math.radians(22.55))
XY = np.c_[nodes[:, 0] * K * COS, nodes[:, 1] * K]
KM2 = (K * COS) * K / 1e6

# name -> way indices
name_ways = collections.defaultdict(set)
for i, w in enumerate(W):
    for n in w["names"]:
        name_ways[n].add(i)
keys = list(name_ways)
kind_arr = np.array([w["kind"] for w in W])
RAIL = set(np.where(kind_arr == "rail")[0]); BOUND = set(np.where(kind_arr == "boundary")[0])
WATER = set(np.where(kind_arr == "water")[0])


def match(name):
    k = kind_of(name)
    if k == "railway":
        return RAIL, "rail"
    if k == "other":
        return set(), "unmappable"
    best = set()
    for a in aliases(name):
        if a in name_ways:
            best |= name_ways[a]
    if not best:
        for a in aliases(name):
            m = process.extractOne(a, keys, scorer=fuzz.ratio, score_cutoff=91)
            if m: best |= name_ways[m[0]]
    if k == "water" and ("hooghly" in norm(name) or "hoogly" in norm(name)):
        best |= BOUND
    return best, ("ok" if best else "missing")


# edge -> way lookup as arrays for fast masks
edge_way = eway


def edges_of(ways):
    if not ways: return np.zeros(E, bool)
    return np.isin(edge_way, np.fromiter(ways, int))


def nodes_of(mask):
    return np.unique(np.r_[eu[mask], ev[mask]])


def route(src, dst, cost):
    # undirected graph, keep cheapest parallel edge
    u = np.r_[eu, ev]; v = np.r_[ev, eu]; c = np.r_[cost, cost]; ei = np.r_[np.arange(E), np.arange(E)]
    o = np.lexsort((c, u * N + v)); u, v, c, ei = u[o], v[o], c[o], ei[o]
    keep = np.r_[True, (u[1:] * N + v[1:]) != (u[:-1] * N + v[:-1])]
    u, v, c, ei = u[keep], v[keep], c[keep], ei[keep]
    M = csr_matrix((c + 1e-9, (u, v)), shape=(N, N))
    lut = dict(zip(zip(u.tolist(), v.tolist()), ei.tolist()))
    dd, pred = dijkstra(M, indices=src, return_predecessors=True, limit=60000)
    if not np.isfinite(dd[dst]): return None
    path, cur = [], dst
    while cur != src:
        p = pred[cur]; path.append((lut[(p, cur)], p, cur)); cur = p
    return path[::-1]


def path_coords(path):
    out = []
    for e, a, b in path:
        pts = gpts[gstart[e]: gstart[e] + glen[e]].tolist()
        if eu[e] != a: pts = pts[::-1]
        out.extend(pts if not out else pts[1:])
    return out


def near_pairs(A, B, r=35):
    if len(A) == 0 or len(B) == 0: return np.array([], int)
    t = cKDTree(XY[B]); d, j = t.query(XY[A], k=1, distance_upper_bound=r)
    ok = np.isfinite(d)
    return A[ok]


SIDES = ["north", "east", "south", "west"]
CORNER = [("north", "east"), ("east", "south"), ("south", "west"), ("west", "north")]
LEG = ["east", "south", "west", "north"]  # route NE->SE along east, SE->SW along south, ...

drafts, report = [], collections.Counter()
HINTS = {}
for w in sorted(SCHED, key=int):
    s = SCHED[w]
    side_ways, unmatched, unmappable = {}, [], []
    for sd in SIDES:
        acc = set()
        for nm in s.get(sd, []):
            ways, st = match(nm)
            if st == "missing": unmatched.append(nm)
            elif st == "unmappable": unmappable.append(nm)
            acc |= ways
        side_ways[sd] = acc
    all_ways = set().union(*side_ways.values())
    masks = {sd: edges_of(side_ways[sd]) for sd in SIDES}
    snodes = {sd: nodes_of(masks[sd]) for sd in SIDES}
    props = {"ward": int(w), "unmatched": unmatched, "unmappable": unmappable}

    # 1) locate the ward: the place where most of its sides' roads come together (250 m grid, 1 km reach)
    votes = collections.defaultdict(set)
    for sd in SIDES:
        cells = {(int(x // 250), int(y // 250)) for x, y in XY[snodes[sd]]} if len(snodes[sd]) < 6000 else set()
        reach = set()
        for cx, cy in cells:
            for dx in range(-4, 5):
                for dy in range(-4, 5):
                    if dx * dx + dy * dy <= 16: reach.add((cx + dx, cy + dy))
        for c in reach: votes[c].add(sd)
    if not votes:
        props["status"] = "manual"; props["why"] = "no named road found"
        drafts.append({"type": "Feature", "properties": props, "geometry": None}); report["manual"] += 1; continue
    top = max(len(v) for v in votes.values())
    best_cells = np.array([c for c, v in votes.items() if len(v) == top], float)
    anchor = (best_cells.mean(0) + .5) * 250
    near = np.hypot(XY[:, 0] - anchor[0], XY[:, 1] - anchor[1]) < 2200
    local_edge = near[eu] & near[ev]
    for sd in SIDES:
        masks[sd] &= local_edge
        snodes[sd] = snodes[sd][np.hypot(*(XY[snodes[sd]] - anchor).T) < 1800]
    props["sides_found"] = sum(1 for sd in SIDES if len(snodes[sd]))
    alon, alat = anchor[0] / (K * COS), anchor[1] / K
    hint = {"anchor": [round(alon, 6), round(alat, 6)], "sides": {}}
    for sd in SIDES:
        items = []
        for nm in s.get(sd, []):
            ways, st = match(nm)
            em = edges_of(ways) & local_edge if ways else np.zeros(E, bool)
            ids = np.where(em)[0]
            if st == "ok" and len(ids) == 0: st = "not near"
            items.append({"name": nm, "status": st if st != "ok" or len(ids) else "not near",
                          "edges": ids[:4000].tolist()})
        hint["sides"][sd] = items
    HINTS[w] = hint

    # 2) corners: shared junction, else nearest approach within 400 m, else the extreme point of the known side
    EXT = {"north": (1, 1), "south": (1, -1), "east": (0, 1), "west": (0, -1)}
    cands, bridged = [], 0
    for a, b in CORNER:
        A, B = snodes[a], snodes[b]
        c = np.intersect1d(A, B)
        if len(c) == 0 and len(A) and len(B):
            t = cKDTree(XY[B]); dd, _ = t.query(XY[A], k=1, distance_upper_bound=400)
            if np.isfinite(dd).any():
                c = A[dd <= dd[np.isfinite(dd)].min() + 30]; bridged += 1
        if len(c) == 0:
            known, missing = (A, b) if len(A) else (B, a)
            if len(known):
                ax, sg = EXT[missing] if len(A) else EXT[a if not len(A) else b]
                ax, sg = EXT[b] if len(A) else EXT[a]
                vals = XY[known, ax] * sg
                c = known[vals >= vals.max() - 40]; bridged += 2
        cands.append(c)
    props["bridged"] = bridged
    if any(len(c) == 0 for c in cands):
        props["status"] = "manual"; props["why"] = "corner not found: " + ", ".join(
            f"{a}-{b}" for (a, b), c in zip(CORNER, cands) if len(c) == 0)
        drafts.append({"type": "Feature", "properties": props, "geometry": None}); report["manual"] += 1; continue

    # choose the most compact, correctly oriented set of corners
    def thin(c, cap=25):
        if len(c) <= cap: return c
        g = {}
        for n in c: g.setdefault((int(XY[n, 0] // 60), int(XY[n, 1] // 60)), n)
        c = np.array(list(g.values()))
        return c if len(c) <= cap else c[np.linspace(0, len(c) - 1, cap).astype(int)]
    cc = [thin(c) for c in cands]
    best, bestv = None, 1e18
    for ne, se, sw, nw in itertools.product(*cc):
        P = XY[[ne, se, sw, nw]]
        per = sum(np.hypot(*(P[i] - P[(i + 1) % 4])) for i in range(4))
        pen = 0
        if P[0, 1] < P[1, 1] - 150: pen += 1  # NE should not be south of SE
        if P[3, 1] < P[2, 1] - 150: pen += 1
        if P[0, 0] < P[3, 0] - 150: pen += 1  # NE should not be west of NW
        if P[1, 0] < P[2, 0] - 150: pen += 1
        v = per * (1 + pen)
        if v < bestv: bestv, best = v, (ne, se, sw, nw)
    corners = list(best)

    base = elen.copy()
    kinds = kind_arr[edge_way]
    base[kinds == "link"] *= 1.5
    anyname = edges_of(all_ways)
    ring, legs_ok, legs = [], True, {}
    for i, sd in enumerate(LEG):
        cost = base.copy()
        cost[anyname & local_edge] *= 0.4
        cost[masks[sd]] *= 0.03
        cost[~local_edge] *= 50
        p = route(corners[i], corners[(i + 1) % 4], cost)
        if p is None: legs_ok = False; break
        legs[sd] = p
        ring.extend(path_coords(p) if not ring else path_coords(p)[1:])
    if not legs_ok or len(ring) < 4:
        props["status"] = "manual"; props["why"] = "no route between corners"
        drafts.append({"type": "Feature", "properties": props, "geometry": None}); report["manual"] += 1; continue

    # scores
    side_cov, tot, named = {}, 0.0, 0.0
    for sd, p in legs.items():
        L = sum(elen[e] for e, _, _ in p); on = sum(elen[e] for e, _, _ in p if masks[sd][e])
        side_cov[sd] = round(on / L, 2) if L else 0
        tot += L; named += sum(elen[e] for e, _, _ in p if anyname[e])
    poly = Polygon(ring)
    valid = poly.is_valid
    if not valid:
        poly = make_valid(poly)
        if poly.geom_type != "Polygon":
            poly = max(getattr(poly, "geoms", [poly]), key=lambda g: g.area if g.geom_type == "Polygon" else 0)
    area = poly.area * KM2 if poly.geom_type == "Polygon" else 0
    cov = named / tot if tot else 0
    props.update({"coverage": round(cov, 2), "side_coverage": side_cov, "area_km2": round(area, 3),
                  "simple": bool(valid), "corners": [nodes[c].round(6).tolist() for c in corners]})
    ok_area = 0.04 <= area <= 8
    if valid and ok_area and cov >= 0.9 and min(side_cov.values()) >= 0.6 and not unmatched and not bridged:
        props["status"] = "draft-strong"
    elif valid and ok_area and cov >= 0.6:
        props["status"] = "draft-check"
    else:
        props["status"] = "draft-weak"
    report[props["status"]] += 1
    drafts.append({"type": "Feature", "properties": props, "geometry": mapping(poly) if area else None})

# overlaps between drafts: two wards must not share area
geoms = {f["properties"]["ward"]: shape(f["geometry"]) for f in drafts if f["geometry"]}
from shapely.strtree import STRtree
ids = list(geoms); tree = STRtree([geoms[i] for i in ids])
for i, wi in enumerate(ids):
    g = geoms[wi]; worst = 0
    for j in tree.query(g):
        wj = ids[j]
        if wj == wi: continue
        inter = g.intersection(geoms[wj]).area
        worst = max(worst, inter / g.area if g.area else 0)
    f = next(x for x in drafts if x["properties"]["ward"] == wi)
    f["properties"]["max_overlap"] = round(worst, 2)
    if worst > 0.05 and f["properties"]["status"] == "draft-strong":
        f["properties"]["status"] = "draft-check"; report["draft-strong"] -= 1; report["draft-check"] += 1

json.dump({"type": "FeatureCollection", "features": drafts}, open(os.path.join(HERE, "drafts209.geojson"), "w"))
for f in drafts:
    h = HINTS.get(str(f["properties"]["ward"]))
    if h is not None:
        h["status"] = f["properties"]["status"]
        h["corners"] = f["properties"].get("corners")
json.dump(HINTS, open(os.path.join(HERE, "hints209.json"), "w"), separators=(",", ":"))
print(dict(report))
