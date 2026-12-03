"""Fill the gaps in OpenStreetMap's Kolkata buildings, and give buildings a height where none is mapped.

Outlines (OpenStreetMap always comes first):
  1. Google Open Buildings v3, keeping only detections at or above Google's published confidence cut-off for 90 per cent
     precision in their S2 cell (cache/ext/google_thresholds.csv).
  2. Microsoft Global ML Building Footprints, only where neither OpenStreetMap nor Google has a building.
  A machine-traced building is added only if at most 10 per cent of it overlaps a building already kept, and it is
  dropped if a mapped street's centre line runs more than 2 m through it: a false building on a lane would wrongly
  close that lane to fire engines. Each building records its source.

Heights: a height mapped in OpenStreetMap comes first. Otherwise the 75th percentile of Google Open Buildings 2.5D
Temporal heights (2023, 4 m grid) over the building's outline. On Kolkata's 1,052 buildings with a mapped height this
estimate is within 3 m for half of them (median error 3.0 m); the old 3-floor guess was within 3 m for 18 per cent.
Estimates under 2.5 m are not used (no clear building signal there).
"""
import csv, gzip, json, os
import numpy as np
import shapely
from shapely import Polygon, LineString, STRtree, from_wkt, make_valid

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
EXT = os.path.join(ROOT, "cache", "ext")
OVERLAP, ON_ROAD_M, MIN_AREA = 0.10, 2.0, 10.0


def _overlapping(cands, kept):
    """True for each candidate that overlaps buildings already kept by more than OVERLAP of its own area."""
    if not len(kept): return np.zeros(len(cands), bool)
    ci, ki = STRtree(kept).query(cands, predicate="intersects")
    a = shapely.area(shapely.intersection(cands[ci], kept[ki]))
    return np.bincount(ci, weights=a, minlength=len(cands)) > OVERLAP * shapely.area(cands)


def _on_road(cands, lines):
    ci, li = STRtree(lines).query(cands, predicate="intersects")
    L = shapely.length(shapely.intersection(cands[ci], lines[li]))
    return np.bincount(ci, weights=L, minlength=len(cands)) > ON_ROAD_M


def _clean(geoms):
    geoms = make_valid(geoms)
    keep = np.array([g.geom_type in ("Polygon", "MultiPolygon") for g in geoms]) & (shapely.area(geoms) >= MIN_AREA)
    return geoms, keep


def _google(to_m, zone):
    thr = {}
    for row in csv.DictReader(open(os.path.join(EXT, "google_thresholds.csv"))):
        thr[row["s2_token"]] = (from_wkt(row["geometry"]), float(row["confidence_threshold_90%_precision"]))
    lat, lon, conf, wkt = [], [], [], []
    for r in csv.reader(gzip.open(os.path.join(EXT, "google.csv.gz"), "rt")):
        lat.append(float(r[0])); lon.append(float(r[1])); conf.append(float(r[3])); wkt.append(r[4])
    lat, lon, conf = map(np.array, (lat, lon, conf))
    cut = np.full(len(lat), np.inf)
    for g, t in thr.values():
        x0, y0, x1, y1 = g.bounds
        near = (lon >= x0) & (lon <= x1) & (lat >= y0) & (lat <= y1)
        if near.any():
            inside = near.copy(); inside[near] = shapely.contains_xy(g, lon[near], lat[near]); cut[inside] = t
    keep = conf >= cut
    geoms = to_m(from_wkt(np.array([w for w, k in zip(wkt, keep) if k], dtype=object)))
    geoms, ok = _clean(geoms); geoms = geoms[ok]
    geoms = geoms[shapely.intersects(zone, geoms)]
    return geoms, {"google_read": int(len(lat)), "google_above_90pct_precision_cutoff": int(keep.sum())}


def _microsoft(to_m, zone):
    polys = []
    for line in gzip.open(os.path.join(EXT, "ms.geojsonl.gz"), "rt"):
        c = json.loads(line)["geometry"]["coordinates"]
        try: polys.append(Polygon(c[0], c[1:]))
        except Exception: continue
    geoms = to_m(np.array(polys, dtype=object))
    geoms, ok = _clean(geoms); geoms = geoms[ok]
    return geoms[shapely.intersects(zone, geoms)], {"microsoft_read": len(polys)}


def add_machine_buildings(blds, roads, zone, m):
    """blds: OpenStreetMap buildings ({"g": shape in metres, ...}). Returns the list with machine-traced buildings added."""
    if not os.path.exists(os.path.join(EXT, "google.csv.gz")): return blds, {"note": "no machine-traced buildings (run tools/fetch_ai_buildings.py)"}
    to_m = m   # shapely.transform works on a whole array of shapes in one pass
    lines = np.array([LineString(r["xy"]) for r in roads], dtype=object)
    kept = np.array([b["g"] for b in blds], dtype=object)
    report = {"osm": len(blds)}
    for name, loader in (("google", _google), ("microsoft", _microsoft)):
        geoms, info = loader(to_m, zone); report.update(info)
        dup = _overlapping(geoms, kept); road = ~dup & _on_road(geoms, lines)
        add = geoms[~dup & ~road]
        report[name] = {"in_area": int(len(geoms)), "already_mapped": int(dup.sum()), "dropped_on_a_street": int(road.sum()), "added": int(len(add))}
        for k, g in enumerate(add):
            blds.append({"id": f"{name[0]}{k}", "g": g, "h": None, "kind": "yes", "name": "", "src": name})
        kept = np.concatenate([kept, add])
    print(json.dumps(report))
    return blds, report


def assign_heights(blds):
    """Set "h" and "hs" (height source: osm, satellite or none) on every building."""
    path = os.path.join(EXT, "heights_2023.npz")
    for b in blds: b["hs"] = "osm" if b["h"] else "none"
    if not os.path.exists(path): return {"note": "no satellite heights (run tools/fetch_heights.py)"}
    from rasterio import features
    from affine import Affine
    z = np.load(path); H = z["height"]; (x0, y1), c = z["origin"], float(z["cell"])
    lab = features.rasterize(((b["g"], k + 1) for k, b in enumerate(blds)), out_shape=H.shape,
                             transform=Affine(c, 0, x0, 0, -c, y1), fill=0, dtype="int32")
    idx = lab.ravel(); order = np.argsort(idx, kind="stable"); st = np.searchsorted(idx[order], np.arange(1, len(blds) + 2))
    hv = H.ravel(); est = np.full(len(blds), np.nan)
    for k, b in enumerate(blds):
        cells = order[st[k]:st[k + 1]]
        if len(cells) == 0:        # smaller than one 4 m cell: use the cell under the building
            p = b["g"].representative_point(); r, q = int((y1 - p.y) / c), int((p.x - x0) / c)
            if not (0 <= r < H.shape[0] and 0 <= q < H.shape[1]): continue
            cells = np.array([r * H.shape[1] + q])
        h = hv[cells]; h = h[np.isfinite(h)]
        if len(h): est[k] = np.percentile(h, 75)
    used = 0
    for k, b in enumerate(blds):
        b["h_sat"] = None if np.isnan(est[k]) else round(float(est[k]), 1)
        if not b["h"] and b["h_sat"] and b["h_sat"] >= 2.5:
            b["h"] = b["h_sat"]; b["hs"] = "satellite"; used += 1
    real = np.array([b["h"] for b in blds if b["hs"] == "osm" and b["h_sat"] is not None])
    sat = np.array([b["h_sat"] for b in blds if b["hs"] == "osm" and b["h_sat"] is not None])
    e = sat - real
    rep = {"satellite_heights_used": used, "check_against_mapped_heights": {"buildings": int(len(e)),
           "median_error_m": round(float(np.median(np.abs(e))), 1), "mean_error_m": round(float(np.abs(e).mean()), 1),
           "within_3m_pct": round(float((np.abs(e) <= 3).mean() * 100), 1), "bias_m": round(float(e.mean()), 1)}}
    print(json.dumps(rep))
    return rep
