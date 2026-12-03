# Mohanagar · মহানগর

**An open digital twin of Kolkata.** *Mohanagar* (মহানগর) is Bengali for "the great city". Every mapped building, lane and ward of the city as one model, with simulations
that run on an ordinary laptop GPU. Free and open source.

**Live viewer:** https://shakhtar-sankur.github.io/Mohanagar/

## Module 1 · Fire Reach (দমকলের নাগাল)

*Can a fire engine reach every building?*

In April 2025, 14 people died in a hotel fire in Burrabazar, where narrow lanes kept fire engines out.
Almost no lane in Kolkata has its width recorded on any open map (269 of 74,015). Fire Reach measures it.

| | |
|---|---|
| Buildings in the 144 wards | **214,359** |
| Measuring points along the roads | **2,242,173** (every 2 m) |
| Lanes too narrow for a fire engine (under 3 m clear) | **2,536** |
| Tight lanes (3 to 3.5 m clear) | **1,178** |
| Buildings more than 30 m of hose from a lane an engine can drive | **12,699** |
| Buildings more than 90 m away | **242** |

**Three vehicles.** The same model, run for a standard engine, a small tender and a fire bike:

| | Fire engine | Small tender | Fire bike |
|---|---|---|---|
| Width (typical) / clear lane needed | 2.5 m / 3.0 m | 2.0 m / 2.5 m | 0.9 m / 1.5 m (also footpaths) |
| Lanes too narrow for it | 2,536 | 1,466 | 241 |
| Buildings more than 30 m of hose away | 12,699 | 8,535 | 5,866 |
| Buildings more than 90 m away | 242 | 141 | 96 |

**Nearest water.** For every building, the closest mapped pond, lake, tank, river or canal, or mapped fire hydrant
or emergency water tank: half of all buildings are within **178 m** of one, 9 in 10 within 494 m.
Only 12 hydrants and 3 water tanks are on the open map for this area.

### How it works

1. **City model** (`tools/fetch_osm.py`, `tools/build_model.py`): full-detail OpenStreetMap buildings, roads and fire
   stations, joined to the 144 wards and projected to metres (UTM 45N).
2. **Clear-width engine** (`engine/`, Rust + WebGPU/WGSL): from a point every 2 m along every road, one ray to the
   left and one to the right find the nearest building wall. A uniform grid of the 995,284 wall segments is walked
   on the GPU (2D DDA) with exact segment intersection. Clear width = left + right.
   Runs on Vulkan, Metal or DirectX 12; 4.5 million rays take about 1.5 s even on a software GPU.
3. **Fire Reach** (`tools/fire_reach.py`): roads too narrow for a fire engine are removed from the street graph;
   drive times run from every mapped fire station; every building gets the hose run from the nearest point a fire
   engine can reach.
4. **Vehicles and water** (`tools/vehicles.py`): the same for the small tender and the fire bike, on one street graph
   that keeps each segment's clear width; the standard engine is computed again here and must match step 3 exactly
   (it does: 201,660 / 12,457 / 242 buildings, 2,536 narrow lanes). Then the nearest water source for every building.
5. **Viewer** (`docs/`): deck.gl (WebGL2) over MapLibre GL.
   * every building in 3D with **real sun shadows** for any hour of the day over Kolkata;
   * **live dispatch**: choose a vehicle, tap a building, and it drives there from the nearest station along the real
     streets, routed in the browser (Dijkstra on 457,038 street points) around the lanes too narrow for that vehicle,
     with the hose run to the door and a line to the nearest water;
   * move freely in every direction: forward, back and sideways, turn, tilt, rise and drop, from the on-screen pad
     or the keyboard (W A S D move, Q E turn, R F tilt, Z X up and down), and an orbit around any view;
   * a skyline view, tilting up to 85 degrees;
   * trees: the 629 OpenStreetMap maps at their real spots, plus trees spread evenly through mapped woods and parks;
   * water that shimmers (1,615 water bodies, 19.4 km²), and lit windows at night drawn by a GPU shader (a visual effect);
   * real heights for the 1,052 buildings whose height is mapped; the rest are drawn as 3 floors (no invented heights);
   * Day and Night, Realistic and Risk lenses, English and Bengali, shareable camera links.

### How it is checked

50,000 rays picked at random are measured again on the CPU with exact double-precision maths against the same walls.
**49,999 agree to within 1.9 mm.** The other one passes through a gap of about 2 mm between two walls, right on
the 2 mm touching rule, where 32-bit (GPU) and 64-bit (CPU) arithmetic round the rule differently; the check reports it
by name (`model/verify.json`).
Agreement is measured across the wall, because a ray almost parallel to a wall moves a long way along it for a
sub-millimetre change. Both use the same written rule: a ray passing within 2 mm of a wall's end touches it.

### Assumptions (in `tools/fire_reach.py` and `tools/vehicles.py`)

* A standard fire engine is 2.5 m wide and needs 3.0 m of clear width; 3.0 to 3.5 m is "tight".
  A small tender, about 2.0 m wide, needs 2.5 m (tight below 3.0 m); a fire bike needs 1.5 m (tight below 2.0 m) and
  may also use footways and paths at 8 km/h. These are typical widths, not a particular model (`tools/vehicles.py`).
* A lane is marked too narrow only where two measuring points in a row (4 m) are narrow.
* Speeds by road type, 8 to 35 km/h; one-way rules are not applied to fire engines.
* Hose bands: within 30 m, 30 to 90 m, beyond 90 m.
* Water distance is a straight line from the building's walls; whether a pump can draw from that water is not checked.

### What it cannot see

* Only **7 fire stations** are on the open map; the city has more, so drive times are upper limits.
* Buildings missing from the open map make a lane look wider than it is; some wards are barely mapped.
  Parked vehicles, stalls, balconies and overhead wires are not measured.
* **For planning and preparation only. It is not a safety certificate for any building or lane.**

## Rebuild

```sh
python3 tools/fetch_osm.py            # OpenStreetMap snapshot into cache/
python3 tools/build_model.py          # city model into model/
cargo build --release --manifest-path engine/Cargo.toml
python3 tools/clearance.py            # GPU clear width + exact check
python3 tools/fire_reach.py           # Fire Reach into data/, viewer files into docs/data/
cp data/fire_summary.json data/fire_wards.json data/fire_stations.geojson docs/data/
python3 tools/fetch_green.py && python3 tools/build_scene.py   # trees, water and hydrants; the 3D scene
python3 tools/vehicles.py             # three vehicles, nearest water, the street graph for the viewer
```

## Next modules

Crowd flow for Durga Puja lanes · flood and storm surge · ground movement from satellite radar.

## Data and licence

Map data © OpenStreetMap contributors, ODbL (snapshot 2 December 2026). Ward boundaries: DataMeet, CC BY-SA.
Basemap: OpenFreeMap. Code: MIT, © 2026 Sankur Kundu.
