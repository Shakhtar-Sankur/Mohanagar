"""Build a routable street/rail/water network of Kolkata from OpenStreetMap (with real junctions).

Output graph.npz + graph_meta.json:
  nodes: lon/lat of junctions
  edges: u, v, length_m, way index, geometry (node coordinate run)
  ways: kind, highway, normalised names
"""
import json, math, os, sys, collections
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from names import norm

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "src")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "graph")
os.makedirs(OUT, exist_ok=True)
K = 111320.0
COS = math.cos(math.radians(22.55))


def dist(a, b):
    return math.hypot((a[0] - b[0]) * K * COS, (a[1] - b[1]) * K)


d = json.load(open(os.path.join(SRC, "osm_topo.json")))
coord = {e["id"]: (e["lon"], e["lat"]) for e in d["elements"] if e["type"] == "node"}
ways = [e for e in d["elements"] if e["type"] == "way" and len(e.get("nodes", [])) > 1]

wmeta = []
use = collections.Counter()
for w in ways:
    t = w.get("tags", {})
    kind = "rail" if "railway" in t else "water" if "waterway" in t else "road"
    names = set()
    for k in ("name", "name:en", "alt_name", "old_name", "official_name", "short_name", "loc_name", "ref"):
        for v in t.get(k, "").split(";"):
            n = norm(v)
            if n: names.add(n)
    if kind == "rail":
        names |= {"eastern railway", "railway line", "railway", "eastern railways permanent way", "circular railway"}
    wmeta.append({"kind": kind, "hw": t.get("highway", t.get("railway", t.get("waterway", ""))),
                  "names": sorted(names), "osm": w["id"]})
    for i, n in enumerate(w["nodes"]):
        use[n] += 1 if 0 < i < len(w["nodes"]) - 1 else 2

# junctions: nodes shared by ways, or way ends
junc = {n for n, c in use.items() if c >= 2}
jid, jlist = {}, []
def J(n):
    if n not in jid:
        jid[n] = len(jlist); jlist.append(coord[n])
    return jid[n]

eu, ev, elen, eway, gstart, glen, gpts = [], [], [], [], [], [], []
for wi, w in enumerate(ways):
    ns = [n for n in w["nodes"] if n in coord]
    seg = [ns[0]]
    for n in ns[1:]:
        seg.append(n)
        if n in junc:
            if len(seg) >= 2:
                pts = [coord[x] for x in seg]
                L = sum(dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
                eu.append(J(seg[0])); ev.append(J(seg[-1])); elen.append(L); eway.append(wi)
                gstart.append(len(gpts)); glen.append(len(pts)); gpts.extend(pts)
            seg = [n]

# city boundary as edges (it follows the river and the city limits)
rel = json.load(open(os.path.join(SRC, "osm_kmc.json")))["elements"][0]
bi = len(wmeta)
wmeta.append({"kind": "boundary", "hw": "boundary", "names": ["kmc boundary", "hooghly river", "boundary"], "osm": 9381363})
for m in rel["members"]:
    if m["type"] != "way": continue
    pts = [(p["lon"], p["lat"]) for p in m["geometry"]]
    for i in range(len(pts) - 1):
        a = len(jlist); jlist.append(pts[i]); b = len(jlist); jlist.append(pts[i + 1])
        eu.append(a); ev.append(b); elen.append(dist(pts[i], pts[i + 1])); eway.append(bi)
        gstart.append(len(gpts)); glen.append(2); gpts.extend([pts[i], pts[i + 1]])

nodes = np.array(jlist)
# merge coincident boundary vertices, then connect layers that never share nodes (rail, water, boundary)
xy = np.c_[nodes[:, 0] * K * COS, nodes[:, 1] * K]
tree = cKDTree(xy)
kind_of_node = np.zeros(len(nodes), dtype=np.int8)  # 0 road, 1 other
for u, v, w in zip(eu, ev, eway):
    if wmeta[w]["kind"] != "road":
        kind_of_node[u] = 1; kind_of_node[v] = 1
road_idx = np.where(kind_of_node == 0)[0]
rtree = cKDTree(xy[road_idx])
li = len(wmeta)
wmeta.append({"kind": "link", "hw": "link", "names": [], "osm": 0})
links = 0
for n in np.where(kind_of_node == 1)[0]:
    dd, j = rtree.query(xy[n], k=1, distance_upper_bound=45)
    if np.isfinite(dd):
        m = road_idx[j]
        eu.append(int(n)); ev.append(int(m)); elen.append(float(dd) + 1); eway.append(li)
        gstart.append(len(gpts)); glen.append(2); gpts.extend([tuple(nodes[n]), tuple(nodes[m])]); links += 1
# join boundary pieces to each other
for a, b in tree.query_pairs(r=1.0):
    eu.append(a); ev.append(b); elen.append(0.5); eway.append(li)
    gstart.append(len(gpts)); glen.append(2); gpts.extend([tuple(nodes[a]), tuple(nodes[b])])

np.savez_compressed(os.path.join(OUT, "graph.npz"), nodes=nodes, eu=np.array(eu), ev=np.array(ev),
                    elen=np.array(elen), eway=np.array(eway), gstart=np.array(gstart), glen=np.array(glen),
                    gpts=np.array(gpts))
json.dump(wmeta, open(os.path.join(OUT, "ways.json"), "w"))
print(f"junctions {len(nodes)}, edges {len(eu)}, ways {len(wmeta)}, links {links}, geometry points {len(gpts)}")
