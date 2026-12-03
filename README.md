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
4. **Viewer** (`docs/`): deck.gl (WebGL2) over MapLibre GL.
   * every building in 3D with **real sun shadows** for any hour of the day over Kolkata;
   * **live dispatch**: tap a building and the nearest fire engine drives there along the real streets, routed in
     the browser (Dijkstra on 440,691 street points) around the lanes too narrow for it, with the hose run to the door;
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

### Assumptions (all in `tools/fire_reach.py`)

* A standard fire engine is 2.5 m wide and needs 3.0 m of clear width; 3.0 to 3.5 m is "tight".
* A lane is marked too narrow only where two measuring points in a row (4 m) are narrow.
* Speeds by road type, 8 to 35 km/h; one-way rules are not applied to fire engines.
* Hose bands: within 30 m, 30 to 90 m, beyond 90 m.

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
python3 tools/fetch_green.py && python3 tools/build_scene.py   # trees and water for the scene
```

## Next modules

Crowd flow for Durga Puja lanes · flood and storm surge · ground movement from satellite radar.

## Data and licence

Map data © OpenStreetMap contributors, ODbL (snapshot 2 December 2026). Ward boundaries: DataMeet, CC BY-SA.
Basemap: OpenFreeMap. Code: MIT, © 2026 Sankur Kundu.
