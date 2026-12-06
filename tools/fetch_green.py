"""OpenStreetMap trees, parks, woods, water, fire hydrants and emergency water tanks for Kolkata (geometry clipped to the city box).
Every request goes through tools/overpass.py (several servers; an area that keeps failing is split into four)."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overpass import fetch   # noqa: E402

S, W, N, E = 22.42, 88.23, 22.645, 88.47
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache", "osm")
Q = {
    "trees.json": 'node["natural"="tree"];',
    "green.json": '(way["natural"~"^(wood|scrub)$"];rel["natural"~"^(wood|scrub)$"];way["landuse"~"^(forest|orchard)$"];rel["landuse"~"^(forest|orchard)$"];'
                  'way["leisure"~"^(park|garden)$"];rel["leisure"~"^(park|garden)$"];);',
    "water.json": '(way["natural"="water"];rel["natural"="water"];way["waterway"="riverbank"];rel["waterway"="riverbank"];);',
    "hydrants.json": 'node["emergency"~"^(fire_hydrant|water_tank|suction_point)$"];',
}
os.makedirs(OUT, exist_ok=True)
for name, body in Q.items():
    # each part is clipped to its own area, so the merged parts cover the city box exactly once
    fetch(lambda s, w, n, e, body=body: f'[out:json][timeout:300][bbox:{s},{w},{n},{e}];{body}out geom({s},{w},{n},{e});',
          (S, W, N, E), os.path.join(OUT, name))
    time.sleep(3)
