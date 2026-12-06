"""Full-detail OpenStreetMap buildings, fire stations and the street network for Kolkata.
Buildings come in a 4x4 grid of small requests; every request goes through tools/overpass.py (several servers, and an
area that keeps failing is split into four), so a busy Overpass server does not stop the weekly rebuild."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overpass import fetch   # noqa: E402

S, W, N, E = 22.42, 88.23, 22.645, 88.47
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache", "osm")

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    n = 4
    for i in range(n):
        for j in range(n):
            box = (S + (N - S) * i / n, W + (E - W) * j / n, S + (N - S) * (i + 1) / n, W + (E - W) * (j + 1) / n)
            fetch(lambda s, w, nn, ee: f'[out:json][timeout:300][bbox:{s},{w},{nn},{ee}];(way["building"];rel["building"];);out geom;',
                  box, os.path.join(OUT, f"b_{i}_{j}.json"))
            time.sleep(3)
    fetch(lambda s, w, nn, ee: f'[out:json][timeout:120][bbox:{s},{w},{nn},{ee}];nwr["amenity"="fire_station"];out center tags;',
          (S, W, N, E), os.path.join(OUT, "fire.json"))
    # multi-part buildings (relations) with their full outlines
    fetch(lambda s, w, nn, ee: f'[out:json][timeout:300][bbox:{s},{w},{nn},{ee}];rel["building"];out geom;',
          (S, W, N, E), os.path.join(OUT, "b_rel.json"))
    # the street network with its nodes (roads, railways and waterways), for the road model and the clear-width rays
    fetch(lambda s, w, nn, ee: f'[out:json][timeout:600][bbox:{s},{w},{nn},{ee}];'
          '(way["highway"]["highway"!~"^(construction|proposed|platform|elevator|steps|corridor|bus_stop)$"];'
          'way["railway"~"^(rail|light_rail|subway|disused|abandoned|narrow_gauge)$"];'
          'way["waterway"~"^(river|canal|drain|stream|ditch|riverbank)$"];);(._;>;);out body qt;',
          (22.42, 88.22, 22.66, 88.47), os.path.join(OUT, "roads_topo.json"))
    print("done")
