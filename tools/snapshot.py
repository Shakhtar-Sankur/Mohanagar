"""Writes docs/data/snapshot.json: the date of the OpenStreetMap data behind the city model, and when it was rebuilt.
The viewer shows that date, so the page always says how fresh its buildings, lanes and Fire Reach are."""
import datetime, json, os, re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
head = open(os.path.join(ROOT, "cache", "osm", "b_0_0.json")).read(1024)
m = re.search(r'"timestamp_osm_base":\s*"([^"]+)"', head)
if not m: raise SystemExit("no OpenStreetMap timestamp in cache/osm/b_0_0.json")
out = {"osm": m.group(1), "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
json.dump(out, open(os.path.join(ROOT, "docs", "data", "snapshot.json"), "w"))
print(out)
