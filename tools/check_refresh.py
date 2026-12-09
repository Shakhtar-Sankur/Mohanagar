"""Quality gates for the weekly rebuild: the new data is published only if every check passes.

    python3 tools/check_refresh.py PREVIOUS_DATA_DIR NEW_DATA_DIR

PREVIOUS_DATA_DIR holds the data the site serves now; NEW_DATA_DIR the freshly rebuilt docs/data. A failed check exits
non-zero, so the workflow stops and the site keeps serving last week's data. Each check is printed with its numbers.
"""
import json, os, sys

prev_dir, new_dir = sys.argv[1], sys.argv[2]
load = lambda d, f: json.load(open(os.path.join(d, f)))
failed = []


def check(ok, what):
    print(("PASS " if ok else "FAIL ") + what, flush=True)
    if not ok: failed.append(what)


# 1. the GPU clear widths agree with the exact CPU re-measurement (same rule as the README's "How it is checked")
v = load(new_dir, "verify.json")
check(v["rays_checked"] == 50000, f"50,000 rays re-measured on the CPU ({v['rays_checked']})")
check(v["agree_within_2mm"] >= 49950, f"at least 49,950 of them agree within 2 mm ({v['agree_within_2mm']})")
# 32-bit numbers (GPU) are spaced about 2 mm apart at these coordinates, so a few millimetres is rounding; anything more
# is a real disagreement (a missed or extra wall) unless it is a named corner-rule case, and it stops the refresh
check(v["wall_position_error_max_mm_excluding_rule_cases"] <= 5.0,
      f"no ray off by more than 5 mm except named 2 mm corner-rule cases (largest {v['wall_position_error_max_mm_excluding_rule_cases']:.2f} mm; "
      f"{v['rays_with_error_over_2mm']} over 2 mm, of which {v['of_which_on_the_2mm_rule']} corner cases)")

# 2. the standard fire engine computed twice (fire_reach.py and vehicles.py) gives exactly the same result
fs, veh = load(new_dir, "fire_summary.json"), load(new_dir, "vehicles.json")["vehicles"]["engine"]
for k in ("buildings", "roads_too_narrow", "roads_tight", "buildings_easy", "buildings_long_hose", "buildings_beyond_long_hose"):
    check(fs[k] == veh[k], f"fire engine, {k}: fire_reach {fs[k]} = vehicles {veh[k]}")

# 3. nothing jumped or collapsed since last week (a broken download shows up here)
po, pv = load(prev_dir, "fire_summary.json"), load(prev_dir, "vehicles.json")
LIMITS = {"buildings": 0.03, "roads_too_narrow": 0.15, "roads_tight": 0.20, "drivable_roads": 0.05}
for k, lim in LIMITS.items():
    a, b = po[k], fs[k]
    check(abs(b - a) <= lim * a, f"{k}: {a:,} -> {b:,} ({(b - a) / a * 100:+.1f}%, allowed ±{lim * 100:.0f}%)")
for vk in ("tender", "bike"):
    a, b = pv["vehicles"][vk]["buildings_beyond_long_hose"], load(new_dir, "vehicles.json")["vehicles"][vk]["buildings_beyond_long_hose"]
    check(abs(b - a) <= max(0.25 * a, 50), f"{vk}, buildings beyond 90 m: {a:,} -> {b:,}")

# 4. every file the viewer reads is there and not empty
need = ["buildings.json", "fire_summary.json", "verify.json", "vehicles.json", "fire_stations.geojson", "wards.geojson",
        "graph.bin.gz", "lanes.geojson.gz", "trees.bin.gz", "glints.geojson.gz", "scene.json", "ward_fire.json",
        "firereach.json", "firereach.csv", "snapshot.json", "ground.bin.gz", "ground.json", "flood.bin.gz", "flood.json"]
chunks = load(new_dir, "buildings.json")
files = need + [f + ".gz" for c in chunks["chunks"] for f in (c["file"], c["file"].replace("b", "v", 1))]   # buildings and their per-vehicle files
missing = [f for f in files if not os.path.exists(os.path.join(new_dir, f)) or os.path.getsize(os.path.join(new_dir, f)) < 20]
check(not missing, "all viewer files present" + (f" (missing or empty: {missing})" if missing else f" ({len(files)} files)"))

# 5. Ground Motion has one value per building, in the same order, and most buildings have a reading
import gzip   # noqa: E402
if os.path.exists(os.path.join(new_dir, "ground.bin.gz")):
    g = gzip.open(os.path.join(new_dir, "ground.bin.gz")).read(); nb = sum(c["n"] for c in chunks["chunks"])
    check(len(g) == nb, f"ground motion: one value per building ({len(g):,} for {nb:,})")
    share = sum(1 for x in g if x != 0x80) / max(nb, 1)
    check(share >= 0.9, f"ground motion: at least 90% of buildings have a reading ({share * 100:.1f}%)")
if os.path.exists(os.path.join(new_dir, "flood.bin.gz")):
    f = gzip.open(os.path.join(new_dir, "flood.bin.gz")).read(); nb = sum(c["n"] for c in chunks["chunks"])
    check(len(f) == 2 * nb, f"flood: two values per building ({len(f):,} for {nb:,})")
    share = sum(1 for x in f[:nb] if x != 0xFF) / max(nb, 1)
    check(share >= 0.9, f"flood: at least 90% of buildings have a reading ({share * 100:.1f}%)")

# 6. the OpenStreetMap data is not older than what the site serves now
so, sn = load(prev_dir, "snapshot.json")["osm"] if os.path.exists(os.path.join(prev_dir, "snapshot.json")) else "", load(new_dir, "snapshot.json")["osm"]
check(sn >= so, f"OpenStreetMap data {sn} is not older than {so or 'the previous data'}")

print(f"\n{len(failed)} check(s) failed" if failed else "\nall checks passed")
sys.exit(1 if failed else 0)
