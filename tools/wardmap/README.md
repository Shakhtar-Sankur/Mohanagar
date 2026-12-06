# Ward map build scripts

These scripts built the ward data of the [Kolkata Ward Map](https://github.com/Shakhtar-Sankur/kolkata-ward-map), which is
now part of Mohanagar (the Wards module and `docs/trace/`). Most are kept here for the record and run from that
repository's layout (its `tools/src/` snapshots, `tools/graph/` and `tools/wards_schedule.json`), with Mohanagar checked
out next to it as `../mohanagar`.

| Script | Builds |
|---|---|
| `build_data.py` | `wards144.geojson`, `wards144.csv`, boroughs, labels, places, `schedule209.json` |
| `parse_census.py`, `parse_wardinfo.py`, `parse_schedule.py`, `names.py` | Census figures, ward facts, the 209-ward schedule, Bengali names |
| `build_search.py` | the search index |
| `build_firereach.py` | `firereach.json` and `firereach.csv` from Mohanagar's model |
| `build_graph.py`, `autotrace.py`, `export_editor.py` | the street graph, automatic drafts and the files of the Ward Tracer |

`build_firereach.py` now runs inside Mohanagar as part of the weekly refresh (it writes `docs/data/firereach.*`). The others
need the Kolkata Ward Map repository; copy their outputs into `docs/data/` (and the tracer's into `docs/trace/`).
