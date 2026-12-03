"""Field check: measure real lanes with a tape and compare them with the model's clear width.

  python3 tools/field_check.py pick    # choose 30 points in 3 walking routes; writes fieldcheck/points.csv (blind: no
                                       # model widths) and fieldcheck/model_widths.json (kept out of the repository
                                       # until the measurements are in, so nobody measuring can see them)
  python3 tools/field_check.py score   # read fieldcheck/measurements.csv (points.csv with the tape widths filled in)
                                       # and report how close the model is

Two widths are taken at each point: wall to wall (what the model measures: the gap between building walls) and the
usable width (the narrowest free gap past stalls, steps, parked vehicles: what a fire crew meets on the day).

Points are on public lanes (residential, living street, unclassified, service, tertiary) where the model found a wall
on both sides, at least 12 m from a junction (width at a junction is ambiguous) and 40 m from each other. In each route
about 4 points are under 3 m, 3 are 3-4 m and 3 are 4-7 m, so both "too narrow" and "wide enough" calls are tested.
"""
import collections, csv, json, math, os, sys
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import shape
from shapely import contains_xy
from osm_shapes import ROOT, TO_LL, TO_M, m

MODEL = os.path.join(ROOT, "model"); OUT = os.path.join(ROOT, "fieldcheck"); os.makedirs(OUT, exist_ok=True)
ROUTES = [("A", "Topsia (ward 66)", [66], (88.3855, 22.5345)),
          ("B", "Burrabazar (wards 42-43)", [42, 43], (88.3565, 22.5800)),
          ("C", "Ward 129", [129], (88.3010, 22.4967))]
BANDS = [(0.0, 3.0, 4), (3.0, 4.0, 3), (4.0, 7.0, 3)]
LANES = {"residential", "living_street", "unclassified", "service", "tertiary"}
RADIUS, SPACING, FROM_JUNCTION = 650.0, 40.0, 12.0


def pick():
    cl = np.load(os.path.join(MODEL, "clearance.npz")); roads = json.load(open(os.path.join(MODEL, "roads.json")))
    blds = json.load(open(os.path.join(MODEL, "buildings.json")))
    wards = {f["properties"]["ward"]: m(shape(f["geometry"])) for f in json.load(open(os.path.join(ROOT, "..", "kolkata-ward-map", "data", "wards144.geojson")))["features"]}
    x, y, rid, w, left, right = cl["x"].astype(float), cl["y"].astype(float), cl["road"], cl["width"], cl["left"], cl["right"]
    hw = np.array([roads[r]["hw"] for r in rid]); name = [roads[r]["name"] for r in rid]
    ok = np.isfinite(w) & (left < 29.9) & (right < 29.9) & np.isin(hw, list(LANES)) & ~((hw == "service") & np.array([roads[r]["service"] in ("parking_aisle", "driveway") for r in rid]))
    # junctions: road nodes used by three or more road ends or ways
    deg = collections.Counter(n for r in roads for n in set(r["nodes"]))
    jxy = [p for r in roads for n, p in zip(r["nodes"], r["xy"]) if deg[n] >= 2]
    near_j = cKDTree(np.array(jxy)).query(np.column_stack([x, y]))[0] < FROM_JUNCTION
    ok &= ~near_j
    # which source the nearest walls come from (OpenStreetMap or machine-traced), for the report
    src_xy = np.array([np.mean(b["xy"][0], axis=0) for b in blds]); src = np.array([b.get("src", "osm") for b in blds]); tree = cKDTree(src_xy)
    rng = np.random.default_rng(2026)
    points, secret = [], {}
    for code, label, wl, centre in ROUTES:
        cx, cy = TO_M.transform(*centre)
        inward = np.zeros(len(x), bool)
        for wd in wl: inward |= contains_xy(wards[wd], x, y)
        near = np.hypot(x - cx, y - cy) < RADIUS
        chosen = []
        for lo, hi, n in BANDS:
            cand = np.flatnonzero(ok & inward & near & (w >= lo) & (w < hi)); rng.shuffle(cand)
            k = 0
            for i in cand:
                if all(math.hypot(x[i] - x[j], y[i] - y[j]) >= SPACING for j in chosen): chosen.append(i); k += 1
                if k == n: break
        # walking order: start nearest the route centre, then always the nearest unvisited point
        order = [min(chosen, key=lambda i: math.hypot(x[i] - cx, y[i] - cy))]; rest = [i for i in chosen if i != order[0]]
        while rest:
            j = min(rest, key=lambda i: math.hypot(x[i] - x[order[-1]], y[i] - y[order[-1]])); order.append(j); rest.remove(j)
        # then 2-opt: reverse any stretch of the walk that makes it shorter, until none does (an open path)
        dist = lambda a, b: math.hypot(x[a] - x[b], y[a] - y[b])
        better = True
        while better:
            better = False
            for a_ in range(1, len(order) - 1):
                for b_ in range(a_ + 1, len(order)):
                    old = dist(order[a_ - 1], order[a_]) + (dist(order[b_], order[b_ + 1]) if b_ + 1 < len(order) else 0)
                    new = dist(order[a_ - 1], order[b_]) + (dist(order[a_], order[b_ + 1]) if b_ + 1 < len(order) else 0)
                    if new < old - 1e-6: order[a_:b_ + 1] = order[a_:b_ + 1][::-1]; better = True
        walk = sum(dist(order[k], order[k + 1]) for k in range(len(order) - 1))
        print(label, "walk (straight lines)", round(walk), "m")
        for k, i in enumerate(order):
            lon, lat = TO_LL.transform(x[i], y[i])
            pid = f"{code}{k + 1:02d}"
            ward = next(wd for wd in wl if contains_xy(wards[wd], x[i], y[i]))
            points.append({"id": pid, "route": label, "ward": ward, "lat": round(lat, 6), "lon": round(lon, 6),
                           "street": name[i] or "(unnamed lane)"})
            _, nb = tree.query([x[i], y[i]], k=6)
            secret[pid] = {"model_width_m": round(float(w[i]), 2), "left_m": round(float(left[i]), 2), "right_m": round(float(right[i]), 2),
                           "walls_from": sorted(set(src[nb].tolist()))}
    cols = ["id", "route", "ward", "street", "lat", "lon", "map_link", "tape_width_m", "usable_width_m", "measured_by", "date_time", "photo_no", "notes"]
    with open(os.path.join(OUT, "points.csv"), "w", newline="") as fh:
        wr = csv.DictWriter(fh, cols); wr.writeheader()
        for p in points:
            wr.writerow({**p, "map_link": f"https://www.google.com/maps/search/?api=1&query={p['lat']},{p['lon']}",
                         "tape_width_m": "", "usable_width_m": "", "measured_by": "", "date_time": "", "photo_no": "", "notes": ""})
    json.dump(secret, open(os.path.join(OUT, "model_widths.json"), "w"), indent=1)
    for p in points: print(p["id"], p["ward"], p["street"][:28].ljust(28), secret[p["id"]]["model_width_m"], secret[p["id"]]["walls_from"])


def score():
    secret = json.load(open(os.path.join(OUT, "model_widths.json")))
    rows = [r for r in csv.DictReader(open(os.path.join(OUT, "measurements.csv"))) if r["tape_width_m"].strip()]
    e = np.array([secret[r["id"]]["model_width_m"] - float(r["tape_width_m"]) for r in rows])
    tape = np.array([float(r["tape_width_m"]) for r in rows]); model = tape + e
    agree = np.mean((model < 3) == (tape < 3)) * 100
    rep = {"lanes_measured": len(rows), "median_error_cm": round(float(np.median(np.abs(e))) * 100), "mean_error_cm": round(float(np.abs(e).mean()) * 100),
           "within_25cm": int((np.abs(e) <= .25).sum()), "within_50cm": int((np.abs(e) <= .5).sum()), "bias_cm": round(float(e.mean()) * 100),
           "same_call_on_3m_rule_pct": round(float(agree), 1)}
    for s in ("osm", "google", "microsoft"):
        sel = [k for k, r in enumerate(rows) if s in secret[r["id"]]["walls_from"]]
        if sel: rep[f"median_error_cm_walls_{s}"] = round(float(np.median(np.abs(e[sel]))) * 100)
    json.dump(rep, open(os.path.join(OUT, "result.json"), "w"), indent=1); print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    {"pick": pick, "score": score}[sys.argv[1] if len(sys.argv) > 1 else "pick"]()
