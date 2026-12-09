# Mohanagar · মহানগর

[![Mohanagar: Kolkata's skyline in 3D along the Hooghly](docs/share.jpg)](https://shakhtar-sankur.github.io/Mohanagar/)

**An open digital twin of Kolkata.** *Mohanagar* (মহানগর) is Bengali for "the great city". Every mapped building, lane and ward of the city as one model, with simulations
that run on an ordinary laptop GPU. Free and open source.

**Live viewer:** https://shakhtar-sankur.github.io/Mohanagar/

## Module 1 · Fire Reach (দমকলের নাগাল)

*Can a fire engine reach every building?*

In April 2025, 14 people died in a hotel fire in Burrabazar, where narrow lanes kept fire engines out.
Almost no lane in Kolkata has its width recorded on any open map (269 of 74,015). Fire Reach measures it.

| | |
|---|---|
| Buildings in the 144 wards | **340,581** (214,359 from OpenStreetMap; 126,222 machine-traced where the open map had none) |
| Buildings with a height | **325,840** (about 1,000 mapped, the rest satellite estimates) |
| Measuring points along the roads | **2,242,173** (every 2 m) |
| Lanes too narrow for a fire engine (under 3 m clear) | **4,156** |
| Tight lanes (3 to 3.5 m clear) | **1,808** |
| Buildings more than 30 m of hose from a lane an engine can drive | **44,882** |
| Buildings more than 90 m away | **4,558** |

**Three vehicles.** The same model, run for a standard engine, a small tender and a fire bike:

| | Fire engine | Small tender | Fire bike |
|---|---|---|---|
| Width (typical) / clear lane needed | 2.5 m / 3.0 m | 2.0 m / 2.5 m | 0.9 m / 1.5 m (also footpaths) |
| Lanes too narrow for it | 4,156 | 2,533 | 494 |
| Buildings more than 30 m of hose away | 44,882 | 30,278 | 18,037 |
| Buildings more than 90 m away | 4,558 | 1,915 | 576 |

**Nearest water.** For every building, the closest mapped pond, lake, tank, river or canal, or mapped fire hydrant
or emergency water tank: half of all buildings are within **183 m** of one, 9 in 10 within 507 m.
Only 12 hydrants and 3 water tanks are on the open map for this area.

### How it works

1. **City model** (`tools/fetch_osm.py`, `tools/build_model.py`): full-detail OpenStreetMap buildings, roads and fire
   stations, joined to the 144 wards and projected to metres (UTM 45N).
   **Filling the gaps** (`tools/fetch_ai_buildings.py`, `tools/fetch_heights.py`, `tools/ext_buildings.py`): where the
   open map has no building, machine-traced outlines are added from Google Open Buildings v3 (only detections above
   Google's published cut-off for 90% precision) and then Microsoft Building Footprints. One is added only if at most
   10% of it overlaps a building already kept, and dropped if a mapped street runs more than 2 m through it (34,489
   dropped), so a false building cannot close a lane. Heights: mapped heights first; otherwise the 75th percentile of
   Google Open Buildings 2.5D (2023) over the outline. On the 1,635 buildings in the model area with a mapped height,
   that estimate is within 3 m for 57% (median error 2.6 m); the old 3-floor guess was within 3 m for 18%.
2. **Clear-width engine** (`engine/`, Rust + WebGPU/WGSL): from a point every 2 m along every road, one ray to the
   left and one to the right find the nearest building wall. A uniform grid of the 1,606,187 wall segments is walked
   on the GPU (2D DDA) with exact segment intersection. Clear width = left + right.
   Runs on Vulkan, Metal or DirectX 12; 4.5 million rays take about 1.5 s even on a software GPU.
3. **Fire Reach** (`tools/fire_reach.py`): roads too narrow for a fire engine are removed from the street graph;
   drive times run from every mapped fire station; every building gets the hose run from the nearest point a fire
   engine can reach.
4. **Vehicles and water** (`tools/vehicles.py`): the same for the small tender and the fire bike, on one street graph
   that keeps each segment's clear width; the standard engine is computed again here and must match step 3 exactly
   (it does: 201,660 / 12,457 / 242 buildings, 2,536 narrow lanes). Then the nearest water source for every building.
5. **Viewer** (`docs/`): deck.gl (WebGL2) over MapLibre GL.
   * **live sky**: it opens at Kolkata's time now (India Standard Time, whatever the viewer's own time zone), with the
     sun where it really is today; the clock moves on every minute, the city turns to night at sunset and back at
     sunrise, and at night the moon is placed where it is, as bright as its phase (low-precision formulas, about
     1 degree and a few minutes at sunrise and sunset). Drag the time or press Day or Night to look at another hour;
     **Live** returns to now;
   * **live weather and air quality** for Kolkata from Open-Meteo (open data, no key), refreshed every 10 minutes:
     temperature, conditions and US AQI (modelled). Cloud and fog soften the shadows and grey the sky;
   * every building in 3D with **real sun shadows** for any hour of the day over Kolkata, from the whole city's skyline
     down to one lane: buildings stream in nearest first; windows, wall shading and shadows fade in as you come closer
     (only the buildings in and next to the view cast shadows, so the shadow map stays sharp);
   * flat concrete roofs with a parapet rim close up, rooftop water tanks on about half the houses and stair rooms
     ("chilekotha") on about seven in ten buildings of three floors or more (visual effects, like the windows; only 15 of
     the 392,783 OpenStreetMap buildings here record a sloped or domed roof);
   * **live dispatch**: choose a vehicle, tap a building, and it drives there from the nearest station along the real
     streets, routed in the browser (Dijkstra on 455,501 street points) around the lanes too narrow for that vehicle,
     with the hose run to the door and a line to the nearest water;
   * move freely in every direction: forward, back and sideways, turn, tilt, rise and drop, from the on-screen pad
     or the keyboard (W A S D move, Q E turn, R F tilt, Z X up and down), and an orbit around any view;
   * a skyline view, tilting up to 85 degrees;
   * trees: the 629 OpenStreetMap maps at their real spots, plus trees spread evenly through mapped woods and parks;
   * water that shimmers (1,615 water bodies, 19.4 km²), and lit windows at night drawn by a GPU shader (a visual effect);
   * heights: mapped where OpenStreetMap has them, satellite estimates elsewhere, 3 floors only where neither exists;
     each building's card says where its outline and height come from;
   * Day and Night, Realistic and Risk lenses, English and Bengali, shareable camera links.

### How it is checked

50,000 rays picked at random are measured again on the CPU with exact double-precision maths against the same walls.
**49,996 agree to within 2 mm.** The other 4 pass within about 2 mm of a wall's corner, right on the 2 mm touching
rule: there 32-bit (GPU) and 64-bit (CPU) arithmetic can decide "touching" differently, since 32-bit numbers are spaced
up to about 2 mm apart 20 km from the grid origin. The check names every such case (`model/verify.json`).
Agreement is measured across the wall, because a ray almost parallel to a wall moves a long way along it for a
sub-millimetre change. Both use the same written rule: a ray passing within 2 mm of a wall's end touches it.
Every weekly rebuild repeats this check on a fresh sample and publishes only if no ray is off by more than 5 mm
(rounding of 32-bit numbers) apart from named corner cases; any ray that is, is logged in full in `verify.json`.

### Assumptions (in `tools/fire_reach.py` and `tools/vehicles.py`)

* A standard fire engine is 2.5 m wide and needs 3.0 m of clear width; 3.0 to 3.5 m is "tight".
  A small tender, about 2.0 m wide, needs 2.5 m (tight below 3.0 m); a fire bike needs 1.5 m (tight below 2.0 m) and
  may also use footways and paths at 8 km/h. These are typical widths, not a particular model (`tools/vehicles.py`).
* A lane is marked too narrow only where two measuring points in a row (4 m) are narrow.
* Speeds by road type, 8 to 35 km/h; one-way rules are not applied to fire engines.
* Hose bands: within 30 m, 30 to 90 m, beyond 90 m.
* Water distance is a straight line from the building's walls; whether a pump can draw from that water is not checked.

### What it cannot see

* **Fire stations:** the 7 on OpenStreetMap, plus 5 not yet mapped there, from Overture Maps places and cross-checked
  ([`tools/fire_stations_listed.csv`](tools/fire_stations_listed.csv)): each is confirmed by a second source (an old
  Calcutta directory's address or phone, or the official station names), its point lies on the street of its address
  (OpenStreetMap reverse lookup) and inside the wards. Stations whose position could not be confirmed this way are left
  out: Gariahat, Alifnagar, Pragati Maidan, Nimtollah, Tollygunge and Patuli. The city has more, so drive times are
  upper limits. Adding the missing stations to OpenStreetMap is the lasting fix; the weekly refresh picks them up.
* Buildings missing from both the open map and the machine-traced sets make a lane look wider than it is; a ward whose
  streets are thinly mapped can make hose runs look longer than they are (the Wards module flags those wards).
  Parked vehicles, stalls, balconies and overhead wires are not measured.
* **For planning and preparation only. It is not a safety certificate for any building or lane.**

### Heights: what was tried

Most heights come from the 2023 satellite height grid (the 75th percentile of the 4 m cells under each building).
[`tools/height_check.py`](tools/height_check.py) tested whether a correction could do better, against the 1,052 buildings
in the wards with a mapped height or floor count, always scoring on 1 km squares the model was not fitted on:

| Estimate | Median error | Within 3 m | Within 5 m |
|---|---|---|---|
| 75th percentile (used) | 3.0 m | 49.7% | 69.9% |
| Robust linear correction | 2.8 m | 53.1% | 74.0% |
| Gradient boosting (machine learning) | 2.9 m | 52.6% | 73.8% |

The correction helps buildings of 8-20 m but makes small houses worse (within 3 m falls from 67% to 39% for buildings
under 8 m), and most of the city's buildings are small, so it is **not** used. Buildings over 20 m come out about 10 m
too short with every method: that is the limit of the satellite data. (Inside the wards the estimate in use is within
3 m for 49.7% of mapped buildings; the 57% quoted above covers all 1,635 mapped buildings in the download box, Howrah
included.) The lasting fix is mapping heights and floor
counts on OpenStreetMap. [`docs/data/mapping_priorities.csv`](docs/data/mapping_priorities.csv) (rebuilt every week)
ranks the wards where mapping outlines and heights would help most: wards with thinly mapped streets first, then by
buildings still machine-traced or without a mapped height.

### What if a lane were wider?

Press **What if? Widen a lane**, tap a red or amber lane and choose a new clear width. The browser edits the street
graph (lanes too narrow to be in it, under 1.5 m, are added as new streets), runs the stations' shortest-path search
again over all 4,55,501 street points, and measures the hose run again for every building within 95 m of a street the
vehicle can now reach: the same rule as `tools/vehicles.py`. Newly reached buildings turn teal, the city totals update,
several lanes can be widened together, and a fire engine sent afterwards drives through the widened lanes.
`tools/check_whatif.py` runs the model's own code with a lane widened; on three lanes in Topsia (2.91 m, 1.2 m and
1.61 m, each widened to 3 m) it gives the same counts as the browser: 72, 70 and 62 buildings newly within 30 m.
It shows the effect on reach only, not cost, ownership or what is practical on the ground.

### Two map designs

Each module has its own map. **Fire Reach** is a cool grey operations map with the city in 3D and real sun shadows,
so the red and amber lanes, the fire stations and the water stand out. **Wards** is a full street map with the city in
3D: every shop, restaurant, school, hospital, place of worship, bus stop and petrol pump from OpenStreetMap with its
icon and name (in English and Bengali where mapped), street and area names, house numbers close in, main roads in
yellow and parks in green. The 3D city is drawn inside the map (deck.gl interleaved with MapLibre), under the map's own
labels, so every name stays readable above the buildings. Tap any place for its card: its kind, its ward and borough,
and a fire engine sent there from the nearest station. Press **3D** for the flat street map. Both follow the live day
and night. The street map comes from OpenFreeMap, rebuilt from OpenStreetMap every week.

## Module 2 · Wards (ওয়ার্ড)

*All 144 wards of the Kolkata Municipal Corporation, inside the 3D city.* The Kolkata Ward Map, merged into Mohanagar.

* **Search** any ward number, area, road, police station, Assembly or Lok Sabha constituency (English or Bengali,
  matched by sound, so বালিগঞ্জ finds Ballygunge), a PIN code, coordinates or any place (online, through Photon).
  A place gets a beacon in 3D and a button that sends a fire engine to the nearest mapped building.
* **Ward columns:** zoomed out, every ward stands as a column whose height and colour show how hard it is for a fire
  engine (or the chosen vehicle) to reach, its people per km² or its population (2011 Census). Tap one to open it.
* **Focus:** an open ward keeps its buildings in colour while the rest of the city turns grey; a light curtain stands
  on its boundary and only its narrow lanes glow. `#ward=66` opens a ward directly.
* **Ward panel:** Fire Reach for all three vehicles with its rank among the 123 comparable wards, nearest water,
  parks and water bodies, the 2011 Census figures with ranks, neighbourhoods, constituencies, police stations,
  boundaries, neighbouring wards and mapped public places.
* Ward facts are from each ward's Wikipedia page; wards 142-144 (formed from Joka in 2012) are shown as one area.
* **Share and print:** share a ward's link, or print a one-page A4 ward sheet (outline with its neighbours, borough,
  area, civic details, 2011 Census and Fire Reach).
* **Your location** finds the ward you are standing in; **public-place pins** (schools, hospitals, police stations and
  more from OpenStreetMap) can be turned on; recent searches are remembered on your device.
* **New 209 wards:** search the notified Schedule II of 11 September 2026 (Notification No. 1728/UDMA-15011(22)/57/2026-LS-MA
  SEC) for the roads that bound each new ward. Typing a number from 1 to 209 offers the new ward too.
* **[Ward Tracer](https://shakhtar-sankur.github.io/Mohanagar/trace/)** (`docs/trace/`): an editor for drawing the 209
  new wards on real streets. It drafts each ward from the official text, routes along the named roads and checks every
  named road against the drawn line, plus self-crossings and overlaps. A ward counts only once it is marked verified.
  Drafts are kept in the browser on your own device.
* **About & data:** sources, licences and downloads in [`docs/data/`](docs/data/): `wards144.geojson`, `wards144.csv`
  (all wards with Census figures), `firereach.csv` and `firereach.json` (Fire Reach by ward) and `schedule209.json`.
* Wards 1-141: DataMeet Municipal Spatial Data (CC BY-SA 2.5 IN), rebuilt into one seamless set so neighbouring wards
  share exactly the same edge. The 141 wards add up exactly to Kolkata's official 2011 total of 4,496,694.
* This is an independent public map, not an official site of the Kolkata Municipal Corporation or the State Election
  Commission; for anything legal the Corporation's own records decide.

The [Kolkata Ward Map](https://github.com/Shakhtar-Sankur/kolkata-ward-map) was a separate site until December 2026; it now
opens the same ward here, and its old links (`#ward=N`, `/trace/`) keep working. Its build scripts are kept in
[`tools/wardmap/`](tools/wardmap/).

## Module 3 · Ground Motion (মাটির নড়াচড়া)

*Is the ground under Kolkata sinking?* Every building is coloured by how fast the ground under it moved up or down
from 2017 to 2026, compared with the city as a whole: red sinks faster, blue rises, grey moves with the city. Tap a
building for its rate in mm a year and its ward's median.

| | |
|---|---|
| Buildings with a reading | **323,613** of 340,582 (95%) |
| On ground sinking more than 3 mm a year faster than the city median | **22,499** |
| The two satellite directions agree | r = 0.86, pixel by pixel |

The numbers come from [Abanamon](https://github.com/Shakhtar-Sankur/Abanamon) (অবনমন), which measures ground motion over
the city from ten years of Sentinel-1 radar (1,436 interferograms from two orbits after the quality check, ASF HyP3 and MintPy) and splits it
into up–down and east–west. [`tools/ground_motion.py`](tools/ground_motion.py) reads its vertical map under the
outlines in the viewer's own building files, so the colours always match this week's buildings: a building's rate
is the mean of the 40 m radar cells its outline overlaps, from cells reliable in both directions, and it has a
reading only if at least half of its outline lies on them. Run on the same buildings, it agrees with Abanamon's own
building table to 0.1 mm a year.

**Limits.** A radar cell is larger than most buildings, so neighbours share a value: it is the ground under and
around a building, not the building itself. Rates are relative to the city's median, not absolute. It is not a safety
rating for any building.

## Module 4 · Flood (বন্যা) · in development

*Where did the September 2025 rain stand?* Every building is coloured by the deepest water at its door in the storm
of 22–23 September 2025, the heaviest rain in Kolkata since 1988, rebuilt from KMC's own rain gauges (195–332 mm):
pale is dry, deeper blue is deeper water. Tap a building for the depth, the hours with more than 10 cm of water and
its ward's share of buildings with water over 30 cm.

| | |
|---|---|
| Buildings with a reading | **338,839** of 340,698 |
| With water over 30 cm at the door | **109,645** (over 50 cm: 74,747) |
| Wet for more than 6 hours | **119,399** |

The numbers come from [Surakkha](https://github.com/Shakhtar-Sankur/Surakkha) (সুরক্ষা), an open flood model of the
city on 20 m cells: rain on the real ground (the Copernicus elevation map with buildings removed and corrected with
NASA ICESat-2 laser heights), flowing between the building outlines, filling the canals and leaving into the Hooghly
only while the tide is lower. [`tools/flood.py`](tools/flood.py) reads Surakkha's map around the outlines in the
viewer's own building files: a building shows the deepest water in any land cell within 10 m of its walls.

**Limits.** Surakkha was tested against the places reported flooded that night by a check fixed in advance: central
Kolkata is found (ranks 67–90, where chance gives 50), the south-east is not (Bansdroni 23, Bijoygarh 28), because the
drains are assumed to take 6 mm of rain an hour everywhere until KMC's figures are known. The viewer says so. A 20 m
cell is larger than a lane, and the value is the street at the door, not the inside. It is not a forecast or a warning.

## Field check (ground truth)

**On a phone:** [shakhtar-sankur.github.io/Mohanagar/field/](https://shakhtar-sankur.github.io/Mohanagar/field/) walks you to each
point with GPS, records both measurements as you type (kept on the phone) and exports `measurements.csv` for the score.
[`fieldcheck/Field-Check-Sheet.pdf`](fieldcheck/Field-Check-Sheet.pdf) is a printable A4 sheet in English and Bengali
for measuring 30 real lanes with a tape, on three walking routes: Topsia (ward 66), Burrabazar (wards 42-43) and
ward 129. Points are chosen by `tools/field_check.py pick`: public lanes with a wall on both sides, away from junctions,
about 4 under 3 m, 3 of 3-4 m and 3 of 4-7 m per route. Each point is measured twice: wall to wall (what the model
measures) and the usable width past stalls, steps and parked vehicles (what a fire crew meets). The check is blind: the
sheet and `fieldcheck/points.csv` carry no model widths; those stay out of the repository until all lanes are
measured. Then `tools/field_check.py score` reports how close the model is.

## Weekly refresh

The city data is rebuilt every Sunday night by [`.github/workflows/refresh.yml`](.github/workflows/refresh.yml)
(and whenever the build changes): fresh OpenStreetMap data, the city model, the clear width of every road (on a
software GPU), Fire Reach, the three vehicles and nearest water, the 3D scene, Fire Reach by ward, Ground Motion
(read from Abanamon under the new outlines) and Flood (read from Surakkha around them). The Google,
Microsoft and satellite-height data do not change and are kept in the `source-data` release. Before anything is
published, [`tools/check_refresh.py`](tools/check_refresh.py) checks that the GPU widths still agree with the exact CPU
re-measurement, that the fire engine gives exactly the same result in both runs, that the number of buildings, narrow
lanes and roads has not jumped or collapsed since last week, that every viewer file is there, and that Ground Motion
and Flood have one value per building with at least 90% of buildings read. If any check fails,
the site keeps last week's data. The checked data goes to the `data-latest` release, and
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) publishes the viewer with it. The viewer shows the date
of the OpenStreetMap data it is built from (`docs/data/snapshot.json`).

## Rebuild

```sh
python3 tools/fetch_osm.py            # OpenStreetMap snapshot into cache/
python3 tools/fetch_ai_buildings.py   # Google and Microsoft building outlines for the city box (streamed)
python3 tools/fetch_heights.py        # Google Open Buildings 2.5D heights, 2023, at 4 m
python3 tools/build_model.py          # city model into model/
cargo build --release --manifest-path engine/Cargo.toml
python3 tools/clearance.py            # GPU clear width + exact check
cp model/verify.json docs/data/
python3 tools/fire_reach.py           # Fire Reach into data/, viewer files into docs/data/
cp data/fire_summary.json data/fire_wards.json data/fire_stations.geojson docs/data/
python3 tools/fetch_green.py && python3 tools/build_scene.py   # trees, water and hydrants; the 3D scene
python3 tools/vehicles.py             # three vehicles, nearest water, the street graph for the viewer
python3 tools/snapshot.py             # the date of the OpenStreetMap data, shown in the viewer
python3 tools/wardmap/build_firereach.py   # Fire Reach by ward
python3 tools/import_wards.py         # ward facts, search index, labels and Fire Reach by ward for the Wards module
python3 tools/ground_motion.py        # Ground Motion: Abanamon's vertical map under every building outline
python3 tools/flood.py                # Flood: Surakkha's September 2025 map around every building outline
python3 tools/check_refresh.py OLD_DATA docs/data   # the checks the weekly refresh must pass
```

## Next modules

Crowd flow for Durga Puja lanes · Flood with KMC's drainage figures, and storm surge.

## Data and licence

Map data © OpenStreetMap contributors, ODbL (snapshot 2 December 2026). Machine-traced buildings and heights:
Google Open Buildings v3 and 2.5D Temporal (CC BY 4.0; W. Sirko et al., arXiv:2107.12283 and arXiv:2310.11622) and
Microsoft Global ML Building Footprints (CDLA Permissive 2.0). Ward boundaries: DataMeet, CC BY-SA. Ward facts:
Wikipedia (CC BY-SA). Census of India 2011. Place search: Photon by Komoot (OpenStreetMap data). Weather and air quality: Open-Meteo (CC BY 4.0).
Ground Motion: contains modified Copernicus Sentinel data 2017–2026 (ESA), processed with ASF HyP3 and MintPy in
[Abanamon](https://github.com/Shakhtar-Sankur/Abanamon). Flood: Copernicus GLO-30 DEM (DLR, Airbus, ESA), NASA ICESat-2 ATL08,
via [Surakkha](https://github.com/Shakhtar-Sankur/Surakkha). Basemap: OpenFreeMap. Code: MIT, © 2026 Sankur Kundu.
