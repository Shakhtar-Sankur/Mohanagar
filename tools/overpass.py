"""OpenStreetMap downloads through Overpass that survive a busy server.

Several public Overpass servers are tried in turn. A reply that timed out on the server (Overpass then answers with a
"runtime error" remark and incomplete data) counts as a failure, never as data. An area that keeps failing is split
into four smaller areas, down to two levels, and the parts are merged back into one file with duplicates removed, so
the files look exactly as if one request had worked. A file is written only once it holds the whole area.
"""
import json, os, sys, time, urllib.parse, urllib.request

SERVERS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass-api.de/api/interpreter",
           "https://overpass.kumi.systems/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]
HEADERS = {"User-Agent": "mohanagar (open digital twin of Kolkata)"}


def query(q):
    """One Overpass query, trying every server twice; the parsed reply, or None."""
    for rnd in range(2):
        for url in SERVERS:
            try:
                b = urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers=HEADERS),
                                           timeout=900).read()
                d = json.loads(b)
                if "error" in d.get("remark", "").lower(): raise RuntimeError(d["remark"][:160])
                return d
            except Exception as e:
                print("  retry", url.split("/")[2], str(e)[:120], file=sys.stderr, flush=True)
                time.sleep(10 + 30 * rnd)
    return None


def _area(make_query, box, depth, max_depth):
    d = query(make_query(*box))
    if d is not None or depth >= max_depth: return d
    s, w, n, e = box; ms, mw = (s + n) / 2, (w + e) / 2
    print(f"  splitting {tuple(round(x, 4) for x in box)} into four", file=sys.stderr, flush=True)
    parts = [_area(make_query, b, depth + 1, max_depth) for b in [(s, w, ms, mw), (s, mw, ms, e), (ms, w, n, mw), (ms, mw, n, e)]]
    if any(p is None for p in parts): return None
    seen, els = set(), []
    for p in parts:
        for el in p["elements"]:
            k = (el["type"], el["id"])
            if k not in seen: seen.add(k); els.append(el)
    out = {k: v for k, v in parts[0].items() if k != "elements"}
    stamps = [p.get("osm3s", {}).get("timestamp_osm_base") for p in parts if p.get("osm3s")]
    if stamps: out["osm3s"] = dict(out.get("osm3s", {}), timestamp_osm_base=min(stamps))   # the oldest part dates the file
    out["elements"] = els
    return out


def fetch(make_query, box, path, max_depth=2, elements_only=False):
    """make_query(s, w, n, e) gives the Overpass QL for an area; writes path once the whole box is in."""
    if os.path.exists(path): return
    d = _area(make_query, box, 0, max_depth)
    if d is None: sys.exit("failed " + os.path.basename(path))
    tmp = path + ".part"
    json.dump(d["elements"] if elements_only else d, open(tmp, "w"))
    os.replace(tmp, path)
    print(os.path.basename(path), len(d["elements"]), "elements", flush=True)
