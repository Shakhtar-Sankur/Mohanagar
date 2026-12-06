"""Where would mapping on OpenStreetMap help Mohanagar most? Writes docs/data/mapping_priorities.csv.

For each ward: how many of its buildings are machine-traced (no OpenStreetMap outline), how many take their height from
the satellite estimate (no mapped height or floor count), and whether its streets are thinly mapped. Wards are ranked
by the buildings still to map (machine-traced outlines plus satellite-only heights), with thinly mapped streets first,
since missing lanes affect Fire Reach the most. Runs after tools/wardmap/build_firereach.py (reads docs/data/firereach.csv).
"""
import csv, os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
D = os.path.join(ROOT, "docs", "data")
rows = []
for r in csv.DictReader(open(os.path.join(D, "firereach.csv"))):
    n = int(r["buildings"] or 0)
    if not n: continue
    mt, sat, mh = int(r["buildings_machine_traced"] or 0), int(r["buildings_with_satellite_height"] or 0), int(r["buildings_with_mapped_height"] or 0)
    rows.append({"ward": r["ward"], "buildings": n, "machine_traced": mt, "machine_traced_pct": round(mt / n * 100, 1),
                 "satellite_height": sat, "satellite_height_pct": round(sat / n * 100, 1), "mapped_height": mh,
                 "streets_thinly_mapped": r["streets_thinly_mapped"], "street_km_per_km2": r["street_km_per_km2"],
                 "to_map": mt + sat})
rows.sort(key=lambda r: (-int(r["streets_thinly_mapped"] == "1"), -r["to_map"]))
for i, r in enumerate(rows): r["priority"] = i + 1
cols = ["priority", "ward", "buildings", "machine_traced", "machine_traced_pct", "satellite_height", "satellite_height_pct", "mapped_height",
        "streets_thinly_mapped", "street_km_per_km2"]
with open(os.path.join(D, "mapping_priorities.csv"), "w", newline="") as fh:
    w = csv.DictWriter(fh, cols, extrasaction="ignore"); w.writeheader(); w.writerows(rows)
tot = sum(r["buildings"] for r in rows)
print(f"{len(rows)} wards; machine-traced {sum(r['machine_traced'] for r in rows) / tot * 100:.1f}%, satellite heights {sum(r['satellite_height'] for r in rows) / tot * 100:.1f}%;",
      "top 10:", [(r["ward"], r["machine_traced_pct"], r["streets_thinly_mapped"]) for r in rows[:10]])
