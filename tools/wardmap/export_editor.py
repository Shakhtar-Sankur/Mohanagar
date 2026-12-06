"""Pack the street network and ward hints for the browser editor (trace/)."""
import json, os, math
import numpy as np
from shapely.geometry import LineString

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "site", "trace", "data")
os.makedirs(OUT, exist_ok=True)
G = np.load(os.path.join(HERE, "graph", "graph.npz"))
W = json.load(open(os.path.join(HERE, "graph", "ways.json")))
nodes, eu, ev, elen, eway, gstart, glen, gpts = (G[k] for k in ("nodes", "eu", "ev", "elen", "eway", "gstart", "glen", "gpts"))
K = 111320.0; COS = math.cos(math.radians(22.55))
TOL = 1.5 / K  # ~1.5 m

# simplified edge geometry, stored as int32 micro-degrees
gs, gl, pts = [], [], []
for e in range(len(eu)):
    p = gpts[gstart[e]: gstart[e] + glen[e]]
    if len(p) > 2:
        q = np.asarray(LineString(p).simplify(TOL, preserve_topology=False).coords)
        p = q if len(q) >= 2 else p[[0, -1]]
    gs.append(len(pts)); gl.append(len(p)); pts.extend(p.tolist())
P = np.round(np.array(pts) * 1e6).astype(np.int32)
Nn = np.round(nodes * 1e6).astype(np.int32)

KIND = {"road": 0, "rail": 1, "water": 2, "boundary": 3, "link": 4}
wkind = np.array([KIND[w["kind"]] for w in W], np.uint8)
names, nidx = [], {}
wname = np.zeros(len(W), np.int32) - 1
for i, w in enumerate(W):
    if w["names"]:
        n = w["names"][0]
        if n not in nidx: nidx[n] = len(names); names.append(n)
        wname[i] = nidx[n]

with open(os.path.join(OUT, "net.bin"), "wb") as f:
    header = np.array([len(Nn), len(eu), len(P), len(W)], np.int32)
    f.write(header.tobytes())
    f.write(Nn.tobytes())
    f.write(np.c_[eu, ev, eway, np.array(gs), np.array(gl)].astype(np.int32).tobytes())
    f.write(elen.astype(np.float32).tobytes())
    f.write(P.tobytes())
    f.write(wkind.tobytes())
    f.write(b"\0" * ((4 - len(wkind) % 4) % 4))
    f.write(wname.tobytes())
json.dump(names, open(os.path.join(OUT, "names.json"), "w"), separators=(",", ":"))

# ward hints, drafts and the official text
hints = json.load(open(os.path.join(HERE, "hints209.json")))
drafts = json.load(open(os.path.join(HERE, "drafts209.geojson")))
for f in drafts["features"]:
    if f["geometry"]:
        f["geometry"]["coordinates"] = json.loads(json.dumps(f["geometry"]["coordinates"]),
                                                  parse_float=lambda x: round(float(x), 6))
    keep = {k: f["properties"].get(k) for k in ("ward", "status", "coverage", "area_km2", "bridged")}
    f["properties"] = keep
json.dump(hints, open(os.path.join(OUT, "hints.json"), "w"), separators=(",", ":"))
json.dump(drafts, open(os.path.join(OUT, "drafts.geojson"), "w"), separators=(",", ":"))
sched = json.load(open(os.path.join(HERE, "wards_schedule.json")))
json.dump({k: v["raw"] for k, v in sched.items()}, open(os.path.join(OUT, "schedule.json"), "w"),
          ensure_ascii=False, separators=(",", ":"))
for fn in sorted(os.listdir(OUT)):
    print(fn, f"{os.path.getsize(os.path.join(OUT, fn)) / 1e6:.2f} MB")
