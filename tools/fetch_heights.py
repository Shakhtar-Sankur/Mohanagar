"""Building height and presence for Kolkata from Google Open Buildings 2.5D Temporal (2023 layer), read at 4 m.

The dataset is a set of GeoTIFF tiles (0.5 m pixels, effective resolution about 4 m, from Sentinel-2) with three bands:
building_fractional_count, building_height (metres above ground, capped at 100) and building_presence (0-1).
Licensed CC BY 4.0 or ODbL 1.0 (user's choice). Google notes that heights were only checked against ground truth in
North America, Europe and Japan; build_model.py checks them against Kolkata's own mapped heights.

Only the parts of the 2023 tiles that cover the 144 wards (plus 300 m) are read, at 4 m, straight from the public bucket.
Writes cache/ext/heights_2023.npz: height and presence grids, and the grid's origin and cell size (EPSG:32645).
"""
import json, os, urllib.request
import numpy as np
os.environ.setdefault("CURL_CA_BUNDLE", "/etc/ssl/certs/ca-certificates.crt")
if os.path.exists("/root/.ccr/ca-bundle.crt"): os.environ["CURL_CA_BUNDLE"] = "/root/.ccr/ca-bundle.crt"
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from shapely.geometry import box
from osm_shapes import ROOT, zone

OUT = os.path.join(ROOT, "cache", "ext"); os.makedirs(OUT, exist_ok=True)
BUCKET = "https://storage.googleapis.com/open-buildings-temporal-data/v1"
CELL = 4.0
x0, y0, x1, y1 = (np.floor(np.array(zone.bounds) / CELL) * CELL).tolist()
x1 += CELL; y1 += CELL
W, H = int((x1 - x0) / CELL), int((y1 - y0) / CELL)
height = np.full((H, W), np.nan, np.float32); presence = np.full((H, W), np.nan, np.float32)

tiles = []
for m in ("39", "3b"):   # the two manifests for UTM zone 45N
    d = json.loads(urllib.request.urlopen(f"{BUCKET}/manifests/{m}_EPSG_32645_2023_06_30.json", timeout=120).read())
    for ts in d["tilesets"]:
        for s in ts["sources"]:
            a = s["affineTransform"]; w = s["dimensions"]["width"] * a["scaleX"]; h = s["dimensions"]["height"] * -a["scaleY"]
            b = box(a["translateX"], a["translateY"] - h, a["translateX"] + w, a["translateY"])
            if b.intersects(zone): tiles.append((d["uriPrefix"].replace("gs://open-buildings-temporal-data/v1", BUCKET) + s["uris"][0], b.intersection(box(x0, y0, x1, y1)).bounds))
print(len(tiles), "tiles")
for url, (bx0, by0, bx1, by1) in tiles:
    # snap the overlap to the 4 m grid, then read that window at 4 m (the tiles' own overviews make this a small read)
    bx0, by0 = np.floor(bx0 / CELL) * CELL, np.floor(by0 / CELL) * CELL; bx1, by1 = np.ceil(bx1 / CELL) * CELL, np.ceil(by1 / CELL) * CELL
    cols, rows = int((bx1 - bx0) / CELL), int((by1 - by0) / CELL)
    with rasterio.open("/vsicurl/" + url) as r:
        win = from_bounds(bx0, by0, bx1, by1, r.transform)
        data = r.read([2, 3], window=win, out_shape=(2, rows, cols), resampling=Resampling.average, boundless=True, fill_value=-99)
    c0, r0 = int((bx0 - x0) / CELL), int((y1 - by1) / CELL)
    hh, pp = data[0], data[1]; ok = (hh > -99) & (pp > -99)
    sub_h = height[r0:r0 + rows, c0:c0 + cols]; sub_p = presence[r0:r0 + rows, c0:c0 + cols]
    sub_h[ok[:sub_h.shape[0], :sub_h.shape[1]]] = hh[:sub_h.shape[0], :sub_h.shape[1]][ok[:sub_h.shape[0], :sub_h.shape[1]]]
    sub_p[ok[:sub_p.shape[0], :sub_p.shape[1]]] = pp[:sub_p.shape[0], :sub_p.shape[1]][ok[:sub_p.shape[0], :sub_p.shape[1]]]
    print(url.split("/")[-1], rows, cols, "filled", int(ok.sum()), flush=True)
np.savez_compressed(os.path.join(OUT, "heights_2023.npz"), height=height, presence=presence, origin=np.array([x0, y1]), cell=CELL)
print("grid", H, W, "covered", round(float(np.isfinite(height).mean()) * 100, 1), "%")
