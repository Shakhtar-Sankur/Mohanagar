"""Machine-traced building outlines for the Kolkata area, from two open datasets (streamed; only the city box is kept).

* Google Open Buildings v3 (polygons, S2 level-6 cells 39f9 and 3a03), licensed CC BY 4.0 or ODbL 1.0 (user's choice).
  Columns: latitude, longitude, area_in_meters, confidence, geometry (WKT), full_plus_code.
* Microsoft Global ML Building Footprints (quadkeys 123133321 and 123133323), licensed CDLA Permissive 2.0.
  GeoJSON lines with "height" (metres; -1 or null where not estimated) and "confidence".

Writes cache/ext/google.csv.gz, cache/ext/google_thresholds.csv and cache/ext/ms.geojsonl.gz.
"""
import csv, gzip, io, json, os, sys, time, urllib.request

S, W, N, E = 22.40, 88.20, 22.67, 88.50
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache", "ext"); os.makedirs(OUT, exist_ok=True)
GOOGLE = [f"https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_6_gzip_no_header/{t}_buildings.csv.gz" for t in ("39f9", "3a03")]
MS = ["https://minedbuildings.z5.web.core.windows.net/global-buildings/2026-02-03/global-buildings.geojsonl/RegionName=India/quadkey=123133321/part-00108-4feead82-d499-422b-94cb-c036c212127a.c000.csv.gz",
      "https://minedbuildings.z5.web.core.windows.net/global-buildings/2026-02-03/global-buildings.geojsonl/RegionName=India/quadkey=123133323/part-00047-4feead82-d499-422b-94cb-c036c212127a.c000.csv.gz"]
csv.field_size_limit(10 ** 8)


def stream(url):
    for attempt in range(4):
        try:
            return gzip.GzipFile(fileobj=urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "mohanagar"}), timeout=300))
        except Exception as e:
            print("retry", url[-40:], e, file=sys.stderr); time.sleep(15 * (attempt + 1))
    sys.exit("failed " + url)


def google():
    path = os.path.join(OUT, "google.csv.gz")
    if os.path.exists(path): return
    kept = seen = 0
    with gzip.open(path + ".part", "wt", newline="") as out:
        w = csv.writer(out)
        for url in GOOGLE:
            for row in csv.reader(io.TextIOWrapper(stream(url), encoding="utf-8")):
                seen += 1
                lat, lon = float(row[0]), float(row[1])
                if S <= lat <= N and W <= lon <= E: w.writerow(row[:5]); kept += 1
                if seen % 5_000_000 == 0: print("google", seen, "read,", kept, "kept", flush=True)
    os.rename(path + ".part", path); print("google done:", kept, "of", seen, flush=True)


def microsoft():
    path = os.path.join(OUT, "ms.geojsonl.gz")
    if os.path.exists(path): return
    kept = seen = 0
    with gzip.open(path + ".part", "wt") as out:
        for url in MS:
            for line in io.TextIOWrapper(stream(url), encoding="utf-8"):
                seen += 1
                f = json.loads(line); x, y = f["geometry"]["coordinates"][0][0][:2]
                if S <= y <= N and W <= x <= E: out.write(line if line.endswith("\n") else line + "\n"); kept += 1
    os.rename(path + ".part", path); print("microsoft done:", kept, "of", seen, flush=True)


def thresholds():
    """Google's published confidence cut-offs per S2 level-4 cell, for 80, 85 and 90 per cent precision."""
    path = os.path.join(OUT, "google_thresholds.csv")
    if not os.path.exists(path):
        open(path, "wb").write(urllib.request.urlopen("https://storage.googleapis.com/open-buildings-data/v3/score_thresholds_s2_level_4.csv", timeout=120).read())


if __name__ == "__main__":
    thresholds(); microsoft(); google()
