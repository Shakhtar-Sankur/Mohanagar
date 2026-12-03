"""Full-detail OpenStreetMap buildings and fire stations for Kolkata, fetched in a 4x4 grid of small requests."""
import json, os, sys, time, urllib.parse, urllib.request
API = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
S, W, N, E = 22.42, 88.23, 22.645, 88.47
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache", "osm")


def get(q, path):
    if os.path.exists(path): return
    data = urllib.parse.urlencode({"data": q}).encode()
    for attempt in range(5):
        try:
            b = urllib.request.urlopen(urllib.request.Request(API, data=data, headers={"User-Agent": "mohanagar"}), timeout=600).read()
            json.loads(b); open(path, "wb").write(b); return
        except Exception as e:
            print("retry", os.path.basename(path), e, file=sys.stderr); time.sleep(20 * (attempt + 1))
    sys.exit("failed " + path)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    n = 4
    for i in range(n):
        for j in range(n):
            s, w = S + (N - S) * i / n, W + (E - W) * j / n
            nn, ee = S + (N - S) * (i + 1) / n, W + (E - W) * (j + 1) / n
            q = f'[out:json][timeout:300][bbox:{s},{w},{nn},{ee}];(way["building"];rel["building"];);out geom;'
            get(q, os.path.join(OUT, f"b_{i}_{j}.json")); print("buildings", i, j, flush=True); time.sleep(5)
    get(f'[out:json][timeout:120][bbox:{S},{W},{N},{E}];nwr["amenity"="fire_station"];out center tags;', os.path.join(OUT, "fire.json"))
    # multi-part buildings (relations) with their full outlines
    get(f'[out:json][timeout:300][bbox:{S},{W},{N},{E}];rel["building"];out geom;', os.path.join(OUT, "b_rel.json"))
    print("done")
