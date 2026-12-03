"""Shared helpers: read mapped areas (water, parks, woods) from the OpenStreetMap cache as shapes in metres (UTM 45N),
clipped to the 144 wards plus 300 m."""
import json, os
import numpy as np
from pyproj import Transformer
from shapely import Polygon, LineString, polygonize, unary_union, make_valid, transform
from shapely.geometry import shape

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OSM = os.path.join(ROOT, "cache", "osm"); WEB = os.path.join(ROOT, "docs", "data")
TO_M = Transformer.from_crs(4326, 32645, always_xy=True); TO_LL = Transformer.from_crs(32645, 4326, always_xy=True)
O = (88.24, 22.42)                      # the viewer stores positions as offsets from here
m = lambda g: transform(g, lambda xy: np.column_stack(TO_M.transform(xy[:, 0], xy[:, 1])))
wards = json.load(open(os.path.join(ROOT, "..", "kolkata-ward-map", "data", "wards144.geojson")))["features"]
zone = unary_union([m(shape(w["geometry"])) for w in wards]).buffer(300)


def polys(path, keep):
    """(shape, tags) for every mapped area in an Overpass file that `keep(tags)` accepts."""
    out = []
    for el in json.load(open(os.path.join(OSM, path)))["elements"]:
        t = el.get("tags", {})
        if not keep(t): continue
        try:
            if el["type"] == "way":
                pts = [(p["lon"], p["lat"]) for p in el.get("geometry", []) if p]
                if len(pts) < 4: continue
                g = Polygon(pts) if pts[0] == pts[-1] else None
            else:
                outer = [LineString([(p["lon"], p["lat"]) for p in mb["geometry"] if p]) for mb in el.get("members", []) if mb.get("role") != "inner" and mb.get("geometry")]
                inner = [LineString([(p["lon"], p["lat"]) for p in mb["geometry"] if p]) for mb in el.get("members", []) if mb.get("role") == "inner" and mb.get("geometry")]
                g = unary_union(list(polygonize(outer).geoms))
                if inner: g = g.difference(unary_union(list(polygonize(inner).geoms)))
            if g is None or g.is_empty: continue
            g = make_valid(m(g)).intersection(zone)
            if not g.is_empty and g.area > 20: out.append((g, t))
        except Exception:
            continue
    return out
