"""Ground Motion module: the vertical rate of the ground under each building, from Abanamon.

Abanamon (https://github.com/Shakhtar-Sankur/Abanamon) measures ground motion over Kolkata from ten years of
Sentinel-1 radar (2017-2026): results/vertical_mm_yr.tif, 40 m pixels, mm/yr relative to the city median, empty
where the ground is not reliable from both orbits. This script reads that map under the building outlines of the
viewer's own chunks (docs/data/b??.bin.gz), so it always matches the buildings being served, week after week:
a building's rate is the mean of the pixels its outline overlaps, weighted by overlap and using reliable pixels
only, and it gets a reading only if at least half of the outline lies on reliable pixels (as in Abanamon's
abanamon/buildings.py).

  docs/data/ground.bin.gz  one signed byte per building, chunk after chunk in docs/data/buildings.json order:
                           the rate in tenths of a mm/yr (clipped to +-12.7), or -128 where there is no reading
  docs/data/ground.json    the totals, the period and, for each ward, the median rate and the share sinking

Usage: python3 tools/ground_motion.py [vertical_mm_yr.tif summary.json]   (default: the files on Abanamon's main)
"""
import gzip, json, os, struct, sys, urllib.request
import numpy as np
import rasterio
import shapely
from pyproj import Transformer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
WEB = os.path.join(ROOT, "docs", "data")
RAW = "https://raw.githubusercontent.com/Shakhtar-Sankur/Abanamon/main/results/"
MIN_COVER, SINKING = 0.5, -3.0          # as in Abanamon: half the outline on reliable pixels; sinking: below -3 mm/yr


def fetch(name, given):
    if given: return given
    path = os.path.join(ROOT, "cache", "abanamon_" + name); os.makedirs(os.path.dirname(path), exist_ok=True)
    urllib.request.urlretrieve(RAW + name, path)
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


def rates(polys, U, tr):
    """Area-weighted mean of the reliable pixels under each outline (NaN without a reading)."""
    ok = np.isfinite(U); H, W = U.shape
    x0, dx, y0, dy = tr.c, tr.a, tr.f, tr.e
    xmin, ymin, xmax, ymax = shapely.bounds(polys).T
    c0 = np.clip(((xmin - x0) // dx).astype(int), 0, W - 1); c1 = np.clip(((xmax - x0) // dx).astype(int), 0, W - 1)
    r0 = np.clip(((ymax - y0) // dy).astype(int), 0, H - 1); r1 = np.clip(((ymin - y0) // dy).astype(int), 0, H - 1)
    inside = (xmax > x0) & (xmin < x0 + W * dx) & (ymin < y0) & (ymax > y0 + H * dy)
    bi, rr, cc = [], [], []
    for i in np.flatnonzero(inside):
        R, C = np.mgrid[r0[i]:r1[i] + 1, c0[i]:c1[i] + 1]
        bi.append(np.full(R.size, i)); rr.append(R.ravel()); cc.append(C.ravel())
    n = len(polys)
    if not bi: return np.full(n, np.nan)
    bi, rr, cc = np.concatenate(bi), np.concatenate(rr), np.concatenate(cc)
    boxes = shapely.box(x0 + cc * dx, y0 + (rr + 1) * dy, x0 + (cc + 1) * dx, y0 + rr * dy)
    a = shapely.area(shapely.intersection(polys[bi], boxes))
    g = ok[rr, cc] & (a > 0)
    a_ok = np.bincount(bi[g], a[g], n); u = np.bincount(bi[g], a[g] * U[rr[g], cc[g]], n)
    area = shapely.area(polys)
    cover = np.divide(a_ok, area, out=np.zeros(n), where=area > 0)
    return np.where((cover >= MIN_COVER) & (a_ok > 0), u / np.maximum(a_ok, 1e-9), np.nan)


def main(tif=None, summ=None):
    tif, summ = fetch("vertical_mm_yr.tif", tif), fetch("summary.json", summ)
    with rasterio.open(tif) as src:
        U, tr, epsg = src.read(1).astype(float), src.transform, src.crs.to_epsg()
    to_m = Transformer.from_crs(4326, epsg, always_xy=True)
    index = json.load(open(os.path.join(WEB, "buildings.json"))); O = np.array(index["origin"])
    vals, wards = [], []
    for c in index["chunks"]:
        rings, ward = chunk_outlines(os.path.join(WEB, c["file"] + ".gz"), O)
        assert len(rings) == c["n"], c["file"]
        polys = np.array([shapely.Polygon(np.column_stack(to_m.transform(r[:, 0], r[:, 1]))) for r in rings], dtype=object)
        vals.append(rates(shapely.make_valid(polys), U, tr)); wards.append(ward)
    v, w = np.concatenate(vals), np.concatenate(wards)
    b = np.where(np.isnan(v), -128, np.clip(np.round(v * 10), -127, 127)).astype(np.int8)
    with gzip.GzipFile(os.path.join(WEB, "ground.bin.gz"), "wb", compresslevel=9, mtime=0) as fh:
        fh.write(b.tobytes())

    has = np.isfinite(v); P = json.load(open(summ))
    per = {}
    for k in np.unique(w[w < 65535]):
        m = w == k; g = m & has
        if g.sum(): per[int(k)] = [round(float(np.median(v[g])), 1), round(float((v[g] < SINKING).mean()), 3), int(g.sum()), int(m.sum())]
    out = {"period": [P["period_ascending"][:4], P["period_ascending"][-8:-4]],
           "buildings": int(len(v)), "with_reading": int(has.sum()), "sinking": int((v[has] < SINKING).sum()), "sinking_limit": SINKING,
           "p5_p50_p95": [round(float(x), 1) for x in np.percentile(v[has], [5, 50, 95])],
           "asc_dsc_r": P["asc_dsc_correlation"]["raw"], "wards": per, "source": "https://github.com/Shakhtar-Sankur/Abanamon"}
    json.dump(out, open(os.path.join(WEB, "ground.json"), "w"), separators=(",", ":"))
    print(f"buildings {len(v):,}, with a reading {has.sum():,}, on ground sinking faster than 3 mm/yr {out['sinking']:,}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
