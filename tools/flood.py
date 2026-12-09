"""Flood module: the water at each building in the storm of 22-23 September 2025, from Surakkha.

Surakkha (https://github.com/Shakhtar-Sankur/Surakkha) is an open flood model of Kolkata on 20 m cells. Its
results/storm2025_v3_flood.tif holds, for the real storm of 22-23 September 2025 rebuilt from KMC's rain gauges,
band 1 = the deepest water in cm and band 2 = the hours with more than 10 cm of water, in tenths (-1 on rivers,
canals and ponds). This script reads that map around the building outlines of the viewer's own chunks
(docs/data/b??.bin.gz), so it always matches the buildings being served: a building gets the deepest water in any
land cell within 10 m of its outline (the water at its door), and the hours above 10 cm of that same cell.

  docs/data/flood.bin.gz  two unsigned bytes per building, chunk after chunk in docs/data/buildings.json order:
                          first every building's depth in 2 cm steps (254 = 5.08 m or more), then every building's
                          hours above 10 cm in 0.2 h steps (254 = 50.8 h or more); 255 in both where there is no
                          reading (outside the model, or only water around it)
  docs/data/flood.json    the totals and, for each ward, the share of buildings with water over 30 cm

Usage: python3 tools/flood.py [storm2025_v3_flood.tif]   (default: the file on Surakkha's main)
"""
import gzip, json, os, struct, sys, urllib.request
import numpy as np
import rasterio
import shapely
from pyproj import Transformer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
WEB = os.path.join(ROOT, "docs", "data")
RAW = "https://raw.githubusercontent.com/Shakhtar-Sankur/Surakkha/main/results/storm2025_v3_flood.tif"
DOOR, DEEP = 10.0, 30          # metres around the outline; "deep" water is over 30 cm


def fetch(given):
    if given: return given
    path = os.path.join(ROOT, "cache", "surakkha_storm2025_v3_flood.tif"); os.makedirs(os.path.dirname(path), exist_ok=True)
    urllib.request.urlretrieve(RAW, path)
    return path


def chunk_outlines(path, O):
    """The outline of every building in one viewer chunk (as tools/fire_reach.py writes it) and its ward."""
    buf = gzip.open(path).read()
    n, m = struct.unpack_from("<2I", buf, 0); o = 8
    pos = np.frombuffer(buf, np.float32, m * 2, o).reshape(-1, 2).astype(float); o += m * 8
    starts = np.frombuffer(buf, np.uint32, n + 1, o); o += (n + 1) * 4
    o += n * 4 * 3 + n * 8                                       # height, hose, drive, hose end
    ward = np.frombuffer(buf, np.uint16, n, o)
    return [pos[starts[i]:starts[i + 1]] + O for i in range(n)], ward


def at_door(polys, D, Hr, tr):
    """For each outline: the deepest water (cm) in a land cell within DOOR metres, and that cell's hours (tenths)."""
    land = D >= 0; H, W = D.shape
    x0, dx, y0, dy = tr.c, tr.a, tr.f, tr.e
    zones = shapely.buffer(polys, DOOR)
    xmin, ymin, xmax, ymax = shapely.bounds(zones).T
    c0 = np.clip(((xmin - x0) // dx).astype(int), 0, W - 1); c1 = np.clip(((xmax - x0) // dx).astype(int), 0, W - 1)
    r0 = np.clip(((ymax - y0) // dy).astype(int), 0, H - 1); r1 = np.clip(((ymin - y0) // dy).astype(int), 0, H - 1)
    inside = (xmax > x0) & (xmin < x0 + W * dx) & (ymin < y0) & (ymax > y0 + H * dy)
    bi, rr, cc = [], [], []
    for i in np.flatnonzero(inside):
        R, C = np.mgrid[r0[i]:r1[i] + 1, c0[i]:c1[i] + 1]
        bi.append(np.full(R.size, i)); rr.append(R.ravel()); cc.append(C.ravel())
    n = len(polys); depth = np.full(n, -1.0); hours = np.full(n, -1.0)
    if not bi: return depth, hours
    bi, rr, cc = np.concatenate(bi), np.concatenate(rr), np.concatenate(cc)
    keep = land[rr, cc]; bi, rr, cc = bi[keep], rr[keep], cc[keep]
    boxes = shapely.box(x0 + cc * dx, y0 + (rr + 1) * dy, x0 + (cc + 1) * dx, y0 + rr * dy)
    hit = shapely.intersects(zones[bi], boxes); bi, rr, cc = bi[hit], rr[hit], cc[hit]
    d = D[rr, cc].astype(float); h = Hr[rr, cc].astype(float)
    order = np.lexsort((-d, bi)); bi, d, h = bi[order], d[order], h[order]   # deepest cell first for each building
    first = np.r_[True, bi[1:] != bi[:-1]]
    depth[bi[first]] = d[first]; hours[bi[first]] = h[first]
    return depth, hours


def main(tif=None):
    tif = fetch(tif)
    with rasterio.open(tif) as src:
        D, Hr, tr, epsg = src.read(1), src.read(2), src.transform, src.crs.to_epsg()
    to_m = Transformer.from_crs(4326, epsg, always_xy=True)
    index = json.load(open(os.path.join(WEB, "buildings.json"))); O = np.array(index["origin"])
    deps, hrs, wards = [], [], []
    for c in index["chunks"]:
        rings, ward = chunk_outlines(os.path.join(WEB, c["file"] + ".gz"), O)
        assert len(rings) == c["n"], c["file"]
        polys = np.array([shapely.Polygon(np.column_stack(to_m.transform(r[:, 0], r[:, 1]))) for r in rings], dtype=object)
        d, h = at_door(shapely.make_valid(polys), D, Hr, tr)
        deps.append(d); hrs.append(h); wards.append(ward)
    d, h, w = np.concatenate(deps), np.concatenate(hrs), np.concatenate(wards)
    has = d >= 0
    bd = np.where(has, np.clip(np.round(d / 2), 0, 254), 255).astype(np.uint8)          # 2 cm steps
    bh = np.where(has, np.clip(np.round(h / 2), 0, 254), 255).astype(np.uint8)          # tenths of an hour / 2 = 0.2 h steps
    with gzip.GzipFile(os.path.join(WEB, "flood.bin.gz"), "wb", compresslevel=9, mtime=0) as fh:
        fh.write(bd.tobytes()); fh.write(bh.tobytes())

    per = {}
    for k in np.unique(w[w < 65535]):
        m = w == k; g = m & has
        if g.sum(): per[int(k)] = [round(float((d[g] > DEEP).mean()), 3), int(np.median(d[g])), int(g.sum())]
    out = {"storm": "22-23 September 2025", "rain_mm": [195, 332], "buildings": int(len(d)), "with_reading": int(has.sum()),
           "over_30cm": int((d[has] > 30).sum()), "over_50cm": int((d[has] > 50).sum()), "wet_over_6h": int((h[has] > 60).sum()),
           "test_mean_rank": 61, "wards": per, "source": "https://github.com/Shakhtar-Sankur/Surakkha"}
    json.dump(out, open(os.path.join(WEB, "flood.json"), "w"), separators=(",", ":"))
    print(f"buildings {len(d):,}, with a reading {has.sum():,}, water over 30 cm {out['over_30cm']:,}, "
          f"over 50 cm {out['over_50cm']:,}, wet over 6 h {out['wet_over_6h']:,}")


if __name__ == "__main__":
    main(*sys.argv[1:2])
