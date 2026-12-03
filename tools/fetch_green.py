"""OpenStreetMap trees, parks, woods, water, fire hydrants and emergency water tanks for Kolkata (geometry clipped to the city box)."""
import json, os, sys, time, urllib.parse, urllib.request
API = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
S, W, N, E = 22.42, 88.23, 22.645, 88.47
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache", "osm")
Q = {
    "trees.json": 'node["natural"="tree"];',
    "green.json": '(way["natural"~"^(wood|scrub)$"];rel["natural"~"^(wood|scrub)$"];way["landuse"~"^(forest|orchard)$"];rel["landuse"~"^(forest|orchard)$"];'
                  'way["leisure"~"^(park|garden)$"];rel["leisure"~"^(park|garden)$"];);',
    "water.json": '(way["natural"="water"];rel["natural"="water"];way["waterway"="riverbank"];rel["waterway"="riverbank"];);',
    "hydrants.json": 'node["emergency"~"^(fire_hydrant|water_tank|suction_point)$"];',
}
for name, body in Q.items():
    path = os.path.join(OUT, name)
    if os.path.exists(path): continue
    q = f'[out:json][timeout:300][bbox:{S},{W},{N},{E}];{body}out geom({S},{W},{N},{E});'
    for attempt in range(5):
        try:
            b = urllib.request.urlopen(urllib.request.Request(API, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "mohanagar"}), timeout=600).read()
            json.loads(b); open(path, "wb").write(b); break
        except Exception as e:
            print("retry", name, e, file=sys.stderr); time.sleep(20 * (attempt + 1))
    else:
        sys.exit("failed " + name)
    print(name, len(json.load(open(path))["elements"]), "elements", flush=True); time.sleep(5)
