/* Mohanagar viewer: deck.gl (WebGL2) city with real sun shadows, over MapLibre; live fire-engine dispatch. */
(() => {
  const { MapboxOverlay, SolidPolygonLayer, PathLayer, ScatterplotLayer, TripsLayer, TextLayer, LightingEffect, AmbientLight,
          DirectionalLight, COORDINATE_SYSTEM, PathStyleExtension, SimpleMeshLayer, LayerExtension } = deck;

  /* ---------- windows: a GPU shader draws a window grid into every wall, floor by floor (a visual effect) ---------- */
  class Windows extends LayerExtension {
    getShaders(ext) {                                     // deck.gl passes the extension itself; "this" is the layer
      const night = ext.opts.night ? "1.0" : "0.0";
      return { inject: {
        "vs:#decl": "out vec3 vWinPos; out vec3 vWinNorm;",
        // after lighting: the vertex's real position (metres) and the wall's direction are both known here
        "vs:DECKGL_FILTER_COLOR": "vWinPos = geometry.position.xyz / project.commonUnitsPerMeter; vWinNorm = geometry.normal;",
        "fs:#decl": "in vec3 vWinPos; in vec3 vWinNorm;",
        "fs:DECKGL_FILTER_COLOR": `
          vec3 wn = normalize(vWinNorm);
          if (abs(wn.z) < 0.3) color.rgb *= mix(0.84, 1.0, smoothstep(0.0, 4.0, vWinPos.z));   // the lowest floors are a little darker, as in shaded lanes
          else if (wn.z > 0.7) {                                                                    // flat concrete roofs, weathered in patches
            vec2 q = vWinPos.xy / 4.0, i0 = floor(q), fq = fract(q), u = fq * fq * (3.0 - 2.0 * fq);   // smooth value noise
            float n00 = fract(sin(dot(i0, vec2(41.3, 289.1))) * 15731.7), n10 = fract(sin(dot(i0 + vec2(1.0, 0.0), vec2(41.3, 289.1))) * 15731.7);
            float n01 = fract(sin(dot(i0 + vec2(0.0, 1.0), vec2(41.3, 289.1))) * 15731.7), n11 = fract(sin(dot(i0 + vec2(1.0, 1.0), vec2(41.3, 289.1))) * 15731.7);
            float stain = mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y);
            vec3 concrete = vec3(0.70, 0.68, 0.64) * (0.93 + 0.09 * stain);
            color.rgb = mix(color.rgb * 1.04, concrete * (${night} > 0.5 ? 0.35 : 1.0) * length(color.rgb) / 1.25, 0.55);
          }
          if (abs(wn.z) < 0.3 && vWinPos.z > 0.6) {
            float along = dot(vWinPos.xy, normalize(vec2(-wn.y, wn.x)));
            vec2 g = vec2(along / 2.7, vWinPos.z / 3.2);                          // a window every 2.7 m, a floor every 3.2 m
            vec2 cell = floor(g), f = fract(g);
            float win = step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.78);
            float r = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
            color.rgb *= 1.0 - 0.28 * win;                                        // glass is darker than plaster
            if (${night} > 0.5) {
              float lit = step(0.52, r) * win;
              vec3 warm = mix(vec3(1.0, 0.74, 0.40), vec3(1.0, 0.92, 0.70), fract(r * 7.0));
              color.rgb = mix(color.rgb, warm, lit * 0.92);
            }
          }` } };
    }
  }
  Windows.extensionName = "Windows";
  const WIN = { day: new Windows({ night: false }), night: new Windows({ night: true }) };

  /* ---------- a low-poly tree: a crown and a trunk, one metre tall, scaled per tree ---------- */
  function treeMeshes() {
    const crown = [], cn = [], trunk = [], tn = [];
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map((p) => { const l = Math.hypot(...p); return p.map((c) => c / l); });
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
             [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const mid = (a, b) => { const p = a.map((c, i) => (c + b[i]) / 2), l = Math.hypot(...p); return p.map((c) => c / l); };
    f = f.flatMap(([a, b, c]) => { const ab = mid(v[a], v[b]), bc = mid(v[b], v[c]), ca = mid(v[c], v[a]); const k = v.length; v.push(ab, bc, ca);
      return [[a, k, k + 2], [b, k + 1, k], [c, k + 2, k + 1], [k, k + 1, k + 2]]; });
    for (const tri of f) for (const i of tri) { const p = v[i]; crown.push(p[0] * 0.36, p[1] * 0.36, 0.64 + p[2] * 0.33); cn.push(p[0], p[1], p[2]); }
    const N = 7;
    for (let i = 0; i < N; i++) {
      const a0 = i / N * 2 * Math.PI, a1 = (i + 1) / N * 2 * Math.PI, r = 0.045;
      const p = (a, z) => [Math.cos(a) * r, Math.sin(a) * r, z], q = (a) => [Math.cos(a), Math.sin(a), 0];
      for (const [pp, nn] of [[p(a0, 0), q(a0)], [p(a1, 0), q(a1)], [p(a1, 0.42), q(a1)], [p(a0, 0), q(a0)], [p(a1, 0.42), q(a1)], [p(a0, 0.42), q(a0)]]) { trunk.push(...pp); tn.push(...nn); }
    }
    const mesh = (p, n) => ({ attributes: { positions: { value: new Float32Array(p), size: 3 }, normals: { value: new Float32Array(n), size: 3 } } });
    return { crown: mesh(crown, cn), trunk: mesh(trunk, tn) };
  }
  const TREE = treeMeshes();
  // a rooftop water tank: a cylinder one metre across and one metre tall, scaled per tank (a visual effect)
  function tankMesh() {
    const P = [], N = [], K = 12;
    for (let i = 0; i < K; i++) {
      const a0 = i / K * 2 * Math.PI, a1 = (i + 1) / K * 2 * Math.PI, c0 = [Math.cos(a0), Math.sin(a0)], c1 = [Math.cos(a1), Math.sin(a1)];
      for (const [x, y, z, nx, ny, nz] of [[c0[0], c0[1], 0, c0[0], c0[1], 0], [c1[0], c1[1], 0, c1[0], c1[1], 0], [c1[0], c1[1], 1, c1[0], c1[1], 0],
                                          [c0[0], c0[1], 0, c0[0], c0[1], 0], [c1[0], c1[1], 1, c1[0], c1[1], 0], [c0[0], c0[1], 1, c0[0], c0[1], 0],
                                          [0, 0, 1.08, 0, 0, 1], [c0[0], c0[1], 1, 0, 0, 1], [c1[0], c1[1], 1, 0, 0, 1]]) { P.push(x * .5, y * .5, z); N.push(nx, ny, nz); }
    }
    return { attributes: { positions: { value: new Float32Array(P), size: 3 }, normals: { value: new Float32Array(N), size: 3 } } };
  }
  const TANK = tankMesh();
  // tanks on about half the houses three floors or taller: at the middle of the roof when that point is on the roof
  function tanksFor(c) {
    const xs = [], hs = [], col = [];
    for (let i = 0; i < c.n; i++) {
      const h = c.H[i] > 0 ? c.H[i] : 9.6, r = ((i * 2654435761) >>> 0) / 4294967296;
      if (h < 6 || h > 40 || r > 0.55) continue;
      const s0 = c.starts[i], s1 = c.starts[i + 1] - 1; if (s1 - s0 < 3) continue;
      let x = 0, y = 0; for (let k = s0; k < s1; k++) { x += c.pos[2 * k]; y += c.pos[2 * k + 1]; } x /= s1 - s0; y /= s1 - s0;
      let inside = false;                                                // point in polygon: skip L-shaped roofs whose middle is outside
      for (let k = s0, j = s1 - 1; k < s1; j = k++) {
        const xi = c.pos[2 * k], yi = c.pos[2 * k + 1], xj = c.pos[2 * j], yj = c.pos[2 * j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      }
      if (!inside) continue;
      xs.push(x, y); hs.push(h); col.push(r < 0.09 ? 1 : 0);
    }
    return { n: hs.length, pos: new Float32Array(xs), h: new Float32Array(hs), white: new Uint8Array(col), data: { length: hs.length } };
  }
  // a rooftop stair room ("chilekotha"): a box one metre each way, scaled per roof (a visual effect)
  function boxMesh() {
    const P = [], N = [], F = [[[1, 0, 0], [[.5, -.5, 0], [.5, .5, 0], [.5, .5, 1], [.5, -.5, 1]]], [[-1, 0, 0], [[-.5, .5, 0], [-.5, -.5, 0], [-.5, -.5, 1], [-.5, .5, 1]]],
      [[0, 1, 0], [[.5, .5, 0], [-.5, .5, 0], [-.5, .5, 1], [.5, .5, 1]]], [[0, -1, 0], [[-.5, -.5, 0], [.5, -.5, 0], [.5, -.5, 1], [-.5, -.5, 1]]], [[0, 0, 1], [[-.5, -.5, 1], [.5, -.5, 1], [.5, .5, 1], [-.5, .5, 1]]]];
    for (const [n, q] of F) for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...q[i]); N.push(...n); }
    return { attributes: { positions: { value: new Float32Array(P), size: 3 }, normals: { value: new Float32Array(N), size: 3 } } };
  }
  const BOX = boxMesh();
  // stair rooms on about seven in ten buildings of three floors or more: set 3 m from the middle of the roof along its
  // first wall, turned square to that wall, only when that spot is on the roof
  function stairsFor(c) {
    const xs = [], hs = [], yaw = [], DX = 1 / (111320 * Math.cos(22.55 * Math.PI / 180)), DY = 1 / 110540;
    const inPoly = (x, y, s0, s1) => { let ins = false;
      for (let k = s0, j = s1 - 1; k < s1; j = k++) { const xi = c.pos[2 * k], yi = c.pos[2 * k + 1], xj = c.pos[2 * j], yj = c.pos[2 * j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
    for (let i = 0; i < c.n; i++) {
      const h = c.H[i] > 0 ? c.H[i] : 9.6, r = ((i * 2246822519) >>> 0) / 4294967296;
      if (h < 9 || h > 60 || r > 0.7) continue;
      const s0 = c.starts[i], s1 = c.starts[i + 1] - 1; if (s1 - s0 < 3) continue;
      let x = 0, y = 0; for (let k = s0; k < s1; k++) { x += c.pos[2 * k]; y += c.pos[2 * k + 1]; } x /= s1 - s0; y /= s1 - s0;
      const ex = (c.pos[2 * s0 + 2] - c.pos[2 * s0]) / DX, ey = (c.pos[2 * s0 + 3] - c.pos[2 * s0 + 1]) / DY, L = Math.hypot(ex, ey); if (L < 6) continue;
      const ux = ex / L, uy = ey / L, sx = x + 3 * ux * DX, sy = y + 3 * uy * DY;
      // the whole box must be on the roof: its four corners inside the outline
      const ok = [[1.6, 1.6], [1.6, -1.6], [-1.6, 1.6], [-1.6, -1.6]].every(([a, b]) => inPoly(sx + (a * ux - b * uy) * DX, sy + (a * uy + b * ux) * DY, s0, s1));
      if (!ok) continue;
      xs.push(sx, sy); hs.push(h); yaw.push(Math.atan2(uy, ux) * 180 / Math.PI);
    }
    return { n: hs.length, pos: new Float32Array(xs), h: new Float32Array(hs), yaw: new Float32Array(yaw), data: { length: hs.length } };
  }
  // the parapet along every roof edge: the outline at roof height, made once per chunk when first seen close up
  function rimsFor(c) {
    if (c.rims) return c.rims;
    const m = c.pos.length / 2, P = new Float32Array(m * 3);
    for (let i = 0; i < c.n; i++) { const h = (c.H[i] > 0 ? c.H[i] : 9.6) + 0.05;
      for (let k = c.starts[i]; k < c.starts[i + 1]; k++) { P[3 * k] = c.pos[2 * k]; P[3 * k + 1] = c.pos[2 * k + 1]; P[3 * k + 2] = h; } }
    return (c.rims = { length: c.n, startIndices: c.starts, attributes: { getPath: { value: P, size: 3 } } });
  }
  const O = [88.24, 22.42];
  const $ = (s) => document.querySelector(s);
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const STYLE = { day: "https://tiles.openfreemap.org/styles/liberty", night: "https://tiles.openfreemap.org/styles/dark" };
  const BAND = [[61, 220, 151], [255, 181, 71], [255, 77, 61]];
  // plaster and lime-wash tones of north Kolkata facades; a few in the city's ochre, salmon and pale green
  const PLASTER = [[236, 226, 206], [229, 214, 186], [222, 206, 178], [240, 232, 218], [214, 200, 176], [233, 219, 196], [226, 209, 170],
                   [219, 196, 170], [235, 223, 190], [210, 190, 160], [236, 214, 150], [226, 180, 152], [200, 210, 180], [238, 226, 196]];
  const BD = "০১২৩৪৫৬৭৮৯";
  let lang = store.get("bt-lang") || "en";
  const num = (x) => (lang === "bn" ? String(x).replace(/\d/g, (d) => BD[d]) : String(x));
  const fmt = (x) => num(Number(x).toLocaleString("en-IN"));

  const T = {
    en: { brand: "Mohanagar", sub: "Open digital twin · Kolkata", m1: "Fire Reach", mw: "Wards", wibtn: "What if? Widen a lane", m2: "Puja crowds", m3: "Flood", m4: "Ground Motion", soon: "soon",
      fEyebrow: "Module 4 · Flood · in development", fTitle: "Where did the September 2025 rain stand?",
      fIntro: "The storm of 22–23 September 2025, rebuilt from KMC's own rain gauges (195–332 mm): the deepest water the model finds at each building's door.",
      fk1: "buildings with water over 30 cm", fk2: "over 50 cm", fk3: "wet for more than 6 hours",
      fDry: "dry", fMid: "30 cm", fDeep: "1 m and more", fNone: "No reading (only river, canal or pond around it)",
      fWarn: "In development: it finds central Kolkata's flooding, but not yet the south-east's (Bansdroni, Bijoygarh, Jadavpur), where water stood for three days. It assumes the drains take 6 mm an hour everywhere until KMC's figures are known. Not a forecast or a warning.",
      fIdle: "Tap any building to see the water at its door.", fHere: "Water at this building's door", fUnit: "cm deepest", fHours: "Hours above 10 cm", fh: "h",
      fS: ["Dry or a little water", "Ankle-deep", "Knee-deep", "Waist-deep or more"],
      fNo: "No reading here: only river, canal or pond around this building.", fWshare: "Buildings in this ward with water over 30 cm", fWmed: "Ward median",
      fM1: "How: 1.8 million cells of 20 m. Rain from KMC's gauges falls on the real ground (a Copernicus elevation map with buildings removed and corrected with NASA ICESat-2 laser heights), flows through the lanes between the building outlines, soaks into parks, fills the canals, and leaves into the Hooghly only while the tide is lower. Every litre of rain is accounted for.",
      fM2: "Tested by a check fixed before the first result was seen: for ten places reported flooded, the mean rank is 61, where chance gives 50. Central places score 67–90; Bansdroni and Bijoygarh score 23 and 28.",
      fM3: "Each building shows the deepest water in any 20 m cell within 10 m of its walls, so it describes the street at its door, not the inside. A 20 m cell is larger than a lane. For planning and preparation only.",
      fLink: "Surakkha: the method, code and test →", fData: "Copernicus GLO-30 DEM (DLR, Airbus, ESA) · NASA ICESat-2 ATL08 · KMC rain gauges · Surakkha (MIT)",
      gEyebrow: "Module 3 · Ground Motion", gTitle: "Is the ground under Kolkata sinking?",
      gIntro: "Ten years of radar from space, 2017–2026: how fast the ground under each building moves up or down, compared with the city as a whole.",
      gk1: "buildings with a reading", gk2: "on ground sinking faster", gk3: "directions agree (r)",
      gSink: "−6 sinking", gCity: "0 like the city", gRise: "+6 rising", gNone: "No reading (water, trees, ground that changed)",
      gIdle: "Tap any building to see the ground under it.", gHere: "Ground under this building", gUnit: "mm a year",
      gS: ["Sinking faster than the city", "Sinking a little faster than the city", "Moving about like the city", "Rising compared with the city"],
      gNo: "No reliable reading here: water, trees, or ground that changed over the ten years.", gWmed: "Ward median", gWshare: "Buildings on ground sinking faster", gWbuild: "Buildings with a reading",
      gM1: "How: Sentinel-1 radar passes from 2017 to 2026, from two directions (northbound and southbound orbits), turned into ground motion with ASF HyP3 and MintPy, then split into up–down and east–west. The two directions agree (r = 0.86, pixel by pixel).",
      gM2: "Each building gets the average of the 40 m radar cells under it. A cell is larger than most buildings, so neighbours share a value: this is the ground under and around a building, not the building itself.",
      gM3: "Rates are relative to the median of the whole city, not absolute, and they are not a safety rating for any building. Sinking faster means more than 3 mm a year below the city median.",
      gLink: "Abanamon: the method, code and data →", gData: "Contains modified Copernicus Sentinel data 2017–2026 (ESA) · ASF HyP3 · MintPy · Abanamon (MIT)",
      eyebrow: "Module 1 · Fire Reach", title: "Can a fire engine reach every building?",
      idle: "Choose a vehicle, then tap any building. The nearest station sends it along the real streets, avoiding lanes too narrow for it.",
      kb: "buildings in 3D", kn: "lanes too narrow", kh: "need a long hose",
      b0: "Within 30 m of where the vehicle can reach", b1: "30–90 m: long hose run", b2: "Beyond 90 m",
      l0: (n) => `Lane under ${n} m clear: this vehicle cannot pass`, l1: (a, b) => `Tight lane, ${a}–${b} m`,
      veh: "Vehicle", vengine: "Fire engine", vtender: "Small tender", vbike: "Fire bike",
      vnote: (w, n, foot) => `About ${w} m wide · needs ${n} m of clear lane` + (foot ? " · may also use footpaths" : ""),
      water: "Nearest water", wk1: "pond or lake", wk2: "river or canal", wk3: "fire hydrant", wk4: "water tank", wn: "typical distance to water", wmap: "Everything about this ward",
      lim4: "Vehicle widths are typical values, not a particular model: a standard engine about 2.5 m wide needs 3.0 m of clear lane, a small tender about 2.0 m wide needs 2.5 m, and a fire bike needs 1.5 m and may also use footpaths at 8 km/h. Road speeds are the same for all three.",
      lim5: "Water: the nearest mapped pond, lake, tank, river or canal, or one of the 12 fire hydrants and 3 water tanks on the open map for this area, measured in a straight line from the walls. Whether a pump can draw from it is not checked.",
      method: "Method, checks and limits", day: "Day", night: "Night", soonmore: "1 more soon", fieldlink: "Field check: measure 30 lanes with a tape →", live: "Live", liveOn: "Live: Kolkata's time now, with the real sun and moon. Moves on every minute.", liveOff: "Showing a chosen time. Press to go back to now.",
      wxc: { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Fog", 51: "Drizzle", 53: "Drizzle", 55: "Drizzle", 56: "Drizzle", 57: "Drizzle", 61: "Rain", 63: "Rain", 65: "Heavy rain", 66: "Rain", 67: "Rain", 80: "Showers", 81: "Showers", 82: "Heavy showers", 95: "Thunderstorm", 96: "Thunderstorm", 99: "Thunderstorm" },
      aqi: ["Good", "Moderate", "Unhealthy for sensitive groups", "Unhealthy", "Very unhealthy", "Hazardous"],
      wxTitle: (w) => `Kolkata now · ${w.temp}°C, feels ${w.feel}°C · humidity ${w.hum}% · wind ${w.wind} km/h` + (w.aqi != null ? ` · air quality ${w.aqi} (US AQI, ${w.aqiTxt}), PM2.5 ${w.pm} µg/m³` : "") + `\nUpdated ${w.at}. Weather and modelled air quality from Open-Meteo, refreshed every 10 minutes. Cloud and fog soften the shadows.\nThe city model (buildings, lanes, Fire Reach) is built from OpenStreetMap data of ${osmDay()}, rebuilt every week.`, real: "Realistic", risk: "Risk",
      lim1: "Fire stations: those on the open map, plus stations not yet mapped there that were cross-checked (amber markers: a point in Overture Maps, confirmed by a second source, on the street of its address). The city has still more, so drive times are upper limits.",
      lim2: "Buildings: 214,359 from OpenStreetMap; where the open map had none, 52,261 traced by machine from satellite images by Google Open Buildings (high-confidence only) and 73,961 by Microsoft. A machine-traced building that a mapped street runs through is left out, so it cannot close a lane by mistake. Heights: about 1,000 mapped; the rest are satellite estimates (Google Open Buildings 2.5D, 2023), which on Kolkata's mapped buildings are within 3 m for 57 per cent; buildings with no clear signal are drawn as 3 floors. Parked vehicles, stalls, balconies and wires are not measured. Windows, rooftop water tanks, stair rooms, parapets and roof weathering are visual effects, not mapped. Trees: 629 stand where OpenStreetMap maps them; the others are spread evenly through mapped woods and parks to show green areas.",
      lim3: "For planning and preparation only. Not a safety certificate for any building or lane.",
      data: "© OpenStreetMap contributors (ODbL), {osm} · Google Open Buildings v3 and 2.5D (CC BY 4.0) · Microsoft Building Footprints (CDLA Permissive 2.0) · Wards: DataMeet (CC BY-SA) · Basemap: OpenFreeMap",
      verify: (v) => `Every lane is measured by 4.5 million GPU rays between the mapped walls. ${v.n} rays picked at random were measured again with exact double-precision maths: ${v.a} agree to within ${v.mm} mm` + (v.r ? `; the other ${v.r} pass within about 2 mm of a wall's corner, right on the 2 mm touching rule, where 32-bit and 64-bit arithmetic round differently.` : "."),
      dispatch: (w) => `Dispatch · Ward ${w}`, min: "min", from: "From", route: "Route", hose: "Hose to the door", height: "Height", m: "m", km: "km",
      hUnknown: "not known (3 floors shown)", hMapped: "mapped", hSat: "satellite estimate", outline: "Outline", srcs: ["OpenStreetMap", "Google (machine-traced)", "Microsoft (machine-traced)"], s0: "Reaches within 30 m", s1: "Long hose run needed", s2: "Beyond 90 m of hose", noRoute: "No drivable route found",
      loading: "Loading the street network…", skyline: "Skyline", keys: "W A S D move · Q E turn · R F tilt · Z X up/down",
      nav: { fwd: "Forward", back: "Back", left: "Left", right: "Right", turnL: "Turn left", turnR: "Turn right", tiltU: "Look up", tiltD: "Look down", up: "Rise", down: "Drop", orbit: "Orbit around", north: "Face north" }, ward: "Ward", wb: "buildings", wl: "need 30–90 m of hose", wf: "beyond 90 m", wd: "typical drive", lane: "Lane", clear: "clear" },
    bn: { brand: "মহানগর", sub: "উন্মুক্ত ডিজিটাল টুইন · কলকাতা", m1: "দমকলের নাগাল", mw: "ওয়ার্ড", wibtn: "যদি গলি চওড়া হত?", m2: "পুজোর ভিড়", m3: "বন্যা", m4: "মাটির নড়াচড়া", soon: "শীঘ্রই",
      fEyebrow: "মডিউল ৪ · বন্যা · তৈরি হচ্ছে", fTitle: "সেপ্টেম্বর ২০২৫-এর বৃষ্টির জল কোথায় দাঁড়িয়েছিল?",
      fIntro: "২২–২৩ সেপ্টেম্বর ২০২৫-এর ঝড়, কলকাতা পুরসভার নিজস্ব বৃষ্টিমাপক যন্ত্রের মাপ (১৯৫–৩৩২ মিমি) থেকে আবার তৈরি: প্রতিটি বাড়ির দরজায় মডেলে সবচেয়ে গভীর জল।",
      fk1: "বাড়ির সামনে ৩০ সেমি-র বেশি জল", fk2: "৫০ সেমি-র বেশি", fk3: "৬ ঘণ্টার বেশি জলমগ্ন",
      fDry: "শুকনো", fMid: "৩০ সেমি", fDeep: "১ মিটার বা বেশি", fNone: "পাঠ নেই (চারপাশে শুধু নদী, খাল বা পুকুর)",
      fWarn: "তৈরি হচ্ছে: মধ্য কলকাতার জল জমা ধরা পড়ে, কিন্তু দক্ষিণ-পূর্বের (বাঁশদ্রোণী, বিজয়গড়, যাদবপুর) এখনও নয়, যেখানে তিন দিন জল দাঁড়িয়ে ছিল। পুরসভার তথ্য না পাওয়া পর্যন্ত ধরা হয়েছে নিকাশি সব জায়গায় ঘণ্টায় ৬ মিমি জল নেয়। এটি পূর্বাভাস বা সতর্কবার্তা নয়।",
      fIdle: "যেকোনো বাড়িতে চাপুন, তার দরজার সামনের জল দেখুন।", fHere: "এই বাড়ির দরজার সামনের জল", fUnit: "সেমি সবচেয়ে গভীর", fHours: "১০ সেমি-র বেশি জল ছিল", fh: "ঘণ্টা",
      fS: ["শুকনো বা সামান্য জল", "গোড়ালি-ডোবা", "হাঁটু-ডোবা", "কোমর-ডোবা বা বেশি"],
      fNo: "এখানে পাঠ নেই: এই বাড়ির চারপাশে শুধু নদী, খাল বা পুকুর।", fWshare: "এই ওয়ার্ডে ৩০ সেমি-র বেশি জলে বাড়ি", fWmed: "ওয়ার্ডের মধ্যমা",
      fM1: "পদ্ধতি: ২০ মিটারের ১৮ লক্ষ ঘর। পুরসভার বৃষ্টিমাপকের বৃষ্টি পড়ে আসল মাটিতে (কোপার্নিকাস উচ্চতা মানচিত্র, বাড়ি সরিয়ে আর নাসার ICESat-2 লেজার উচ্চতা দিয়ে সংশোধিত), বাড়িগুলির মাঝের গলি দিয়ে বয়ে যায়, পার্কে শুষে নেয়, খাল ভরায়, আর জোয়ার নামলে তবেই হুগলিতে যায়। প্রতিটি লিটার বৃষ্টির হিসাব মেলে।",
      fM2: "যাচাই, প্রথম ফল দেখার আগেই ঠিক করা: জল জমার খবর পাওয়া দশটি জায়গার গড় স্থান ৬১, যেখানে আন্দাজে মিলত ৫০। মধ্য কলকাতার জায়গাগুলি ৬৭–৯০; বাঁশদ্রোণী আর বিজয়গড় ২৩ ও ২৮।",
      fM3: "প্রতিটি বাড়ি দেখায় তার দেওয়াল থেকে ১০ মিটারের মধ্যে যেকোনো ২০ মিটার ঘরের সবচেয়ে গভীর জল, অর্থাৎ দরজার সামনের রাস্তা, বাড়ির ভেতর নয়। ২০ মিটারের ঘর একটি গলির চেয়ে বড়। শুধু পরিকল্পনা ও প্রস্তুতির জন্য।",
      fLink: "সুরক্ষা: পদ্ধতি, কোড ও যাচাই →", fData: "Copernicus GLO-30 DEM (DLR, Airbus, ESA) · NASA ICESat-2 ATL08 · KMC rain gauges · Surakkha (MIT)",
      gEyebrow: "মডিউল ৩ · মাটির নড়াচড়া", gTitle: "কলকাতার মাটি কি বসে যাচ্ছে?",
      gIntro: "মহাকাশ থেকে দশ বছরের রাডার, ২০১৭–২০২৬: গোটা শহরের তুলনায় প্রতিটি বাড়ির নীচের মাটি কত দ্রুত ওঠে বা নামে।",
      gk1: "বাড়ির পাঠ মিলেছে", gk2: "দ্রুত বসা মাটিতে", gk3: "দুই দিকের মিল (r)",
      gSink: "−৬ বসছে", gCity: "০ শহরের মতো", gRise: "+৬ উঠছে", gNone: "পাঠ নেই (জল, গাছপালা, বদলে যাওয়া জমি)",
      gIdle: "যেকোনো বাড়িতে চাপুন, তার নীচের মাটির খবর দেখুন।", gHere: "এই বাড়ির নীচের মাটি", gUnit: "মিমি প্রতি বছর",
      gS: ["শহরের চেয়ে দ্রুত বসছে", "শহরের চেয়ে একটু দ্রুত বসছে", "প্রায় শহরের মতোই নড়ছে", "শহরের তুলনায় উঠছে"],
      gNo: "এখানে নির্ভরযোগ্য পাঠ নেই: জল, গাছপালা, বা দশ বছরে বদলে যাওয়া জমি।", gWmed: "ওয়ার্ডের মধ্যমা", gWshare: "দ্রুত বসা মাটিতে বাড়ি", gWbuild: "পাঠ মিলেছে এমন বাড়ি",
      gM1: "পদ্ধতি: ২০১৭ থেকে ২০২৬ পর্যন্ত সেন্টিনেল-১ রাডারের ছবি, দুই দিক থেকে (উত্তরমুখী ও দক্ষিণমুখী কক্ষপথ), ASF HyP3 ও MintPy দিয়ে মাটির নড়াচড়ায় রূপান্তর, তারপর ওঠা-নামা আর পূর্ব-পশ্চিমে ভাগ। দুই দিকের ফল মেলে (r = ০.৮৬, প্রতিটি বিন্দুতে)।",
      gM2: "প্রতিটি বাড়ি পায় তার নীচের ৪০ মিটার রাডার-ঘরগুলির গড়। একটি ঘর বেশিরভাগ বাড়ির চেয়ে বড়, তাই পাশাপাশি বাড়ির মান এক হয়: এটি বাড়ির নীচের ও চারপাশের মাটির নড়াচড়া, বাড়িটির নিজের নয়।",
      gM3: "হারগুলি গোটা শহরের মধ্যমার তুলনায়, চূড়ান্ত মাপ নয়, এবং কোনও বাড়ির নিরাপত্তার মাপকাঠি নয়। দ্রুত বসা মানে শহরের মধ্যমার চেয়ে বছরে ৩ মিমি-র বেশি নীচে নামা।",
      gLink: "অবনমন: পদ্ধতি, কোড ও তথ্য →", gData: "Contains modified Copernicus Sentinel data 2017–2026 (ESA) · ASF HyP3 · MintPy · Abanamon (MIT)",
      eyebrow: "মডিউল ১ · দমকলের নাগাল", title: "দমকলের গাড়ি কি প্রতিটি বাড়িতে পৌঁছোতে পারে?",
      idle: "একটি গাড়ি বেছে নিন, তারপর যে কোনও বাড়িতে ট্যাপ করুন। নিকটতম কেন্দ্র থেকে গাড়িটি আসল রাস্তা ধরে রওনা দেবে, তার পক্ষে খুব সরু গলি এড়িয়ে।",
      kb: "বাড়ি ৩ডি-তে", kn: "খুব সরু গলি", kh: "লম্বা হোস লাগবে",
      b0: "গাড়ি যেখানে পৌঁছোয় তার ৩০ মিটারের মধ্যে", b1: "৩০–৯০ মিটার: লম্বা হোস", b2: "৯০ মিটারের বেশি",
      l0: (n) => `${n} মিটারের কম ফাঁকা গলি: এই গাড়ি ঢুকবে না`, l1: (a, b) => `আঁটসাঁট গলি, ${a}–${b} মিটার`,
      veh: "গাড়ি", vengine: "দমকলের গাড়ি", vtender: "ছোট টেন্ডার", vbike: "ফায়ার বাইক",
      vnote: (w, n, foot) => `প্রায় ${w} মিটার চওড়া · ${n} মিটার ফাঁকা গলি লাগে` + (foot ? " · ফুটপাথেও চলতে পারে" : ""),
      water: "নিকটতম জল", wk1: "পুকুর বা জলাশয়", wk2: "নদী বা খাল", wk3: "ফায়ার হাইড্রেন্ট", wk4: "জলের ট্যাঙ্ক", wn: "জলের সাধারণ দূরত্ব", wmap: "এই ওয়ার্ডের সব তথ্য",
      lim4: "গাড়ির মাপগুলি সাধারণ মান, কোনও নির্দিষ্ট মডেল নয়: প্রায় ২.৫ মিটার চওড়া সাধারণ দমকলের গাড়ির ৩.০ মিটার ফাঁকা গলি লাগে, প্রায় ২.০ মিটার চওড়া ছোট টেন্ডারের ২.৫ মিটার, আর ফায়ার বাইকের ১.৫ মিটার; বাইক ঘণ্টায় ৮ কিমি বেগে ফুটপাথেও চলতে পারে। রাস্তায় তিনটির গতি একই ধরা হয়েছে।",
      lim5: "জল: মানচিত্রে থাকা নিকটতম পুকুর, জলাশয়, ট্যাঙ্ক, নদী বা খাল, অথবা এই এলাকার উন্মুক্ত মানচিত্রে থাকা ১২টি ফায়ার হাইড্রেন্ট ও ৩টি জলের ট্যাঙ্কের একটি, দেওয়াল থেকে সোজা লাইনে মাপা। সেখান থেকে পাম্প জল টানতে পারবে কি না, তা যাচাই করা হয়নি।",
      method: "পদ্ধতি, যাচাই ও সীমাবদ্ধতা", day: "দিন", night: "রাত", soonmore: "আরও ১টি শীঘ্রই", fieldlink: "মাঠে যাচাই: ফিতে দিয়ে ৩০টি গলি মাপুন →", live: "লাইভ", liveOn: "লাইভ: কলকাতার এখনকার সময়, আসল সূর্য আর চাঁদ সমেত। প্রতি মিনিটে এগোয়।", liveOff: "বেছে নেওয়া সময় দেখানো হচ্ছে। এখনকার সময়ে ফিরতে চাপুন।",
      wxc: { 0: "পরিষ্কার আকাশ", 1: "প্রায় পরিষ্কার", 2: "আংশিক মেঘলা", 3: "মেঘলা", 45: "কুয়াশা", 48: "কুয়াশা", 51: "গুঁড়ি গুঁড়ি বৃষ্টি", 53: "গুঁড়ি গুঁড়ি বৃষ্টি", 55: "গুঁড়ি গুঁড়ি বৃষ্টি", 56: "গুঁড়ি গুঁড়ি বৃষ্টি", 57: "গুঁড়ি গুঁড়ি বৃষ্টি", 61: "বৃষ্টি", 63: "বৃষ্টি", 65: "ভারী বৃষ্টি", 66: "বৃষ্টি", 67: "বৃষ্টি", 80: "বৃষ্টি", 81: "বৃষ্টি", 82: "ভারী বৃষ্টি", 95: "বজ্রবিদ্যুৎ সহ বৃষ্টি", 96: "বজ্রবিদ্যুৎ সহ বৃষ্টি", 99: "বজ্রবিদ্যুৎ সহ বৃষ্টি" },
      aqi: ["ভালো", "মাঝারি", "সংবেদনশীলদের জন্য অস্বাস্থ্যকর", "অস্বাস্থ্যকর", "খুব অস্বাস্থ্যকর", "বিপজ্জনক"],
      wxTitle: (w) => `কলকাতা এখন · ${num(w.temp)}°C, অনুভূত ${num(w.feel)}°C · আর্দ্রতা ${num(w.hum)}% · বাতাস ${num(w.wind)} কিমি/ঘণ্টা` + (w.aqi != null ? ` · বাতাসের মান ${num(w.aqi)} (US AQI, ${w.aqiTxt}), PM2.5 ${num(w.pm)} µg/m³` : "") + `\nহালনাগাদ ${num(w.at)}। আবহাওয়া ও মডেল-ভিত্তিক বাতাসের মান: Open-Meteo, প্রতি ১০ মিনিটে নতুন। মেঘ ও কুয়াশায় ছায়া নরম হয়।\nশহরের মডেল (বাড়ি, গলি, দমকলের নাগাল) ${osmDay()}-এর OpenStreetMap থেকে, প্রতি সপ্তাহে নতুন করে তৈরি।`, real: "বাস্তব", risk: "ঝুঁকি",
      lim1: "দমকল কেন্দ্র: উন্মুক্ত মানচিত্রে যেগুলি আছে, আর যেগুলি এখনও নেই কিন্তু যাচাই করা হয়েছে (হলুদ চিহ্ন: Overture Maps-এর বিন্দু, দ্বিতীয় সূত্রে নিশ্চিত, ঠিকানার রাস্তাতেই)। শহরে আরও কেন্দ্র আছে, তাই পৌঁছোনোর সময় সর্বোচ্চ সীমা।",
      lim2: "বাড়ি: ২,১৪,৩৫৯টি OpenStreetMap থেকে; যেখানে উন্মুক্ত মানচিত্রে বাড়ি ছিল না, সেখানে উপগ্রহচিত্র থেকে যন্ত্রে আঁকা ৫২,২৬১টি Google Open Buildings (শুধু উচ্চ আস্থার) ও ৭৩,৯৬১টি Microsoft থেকে। যে যন্ত্রে-আঁকা বাড়ির মধ্য দিয়ে মানচিত্রের রাস্তা গেছে, সেটি বাদ, যাতে ভুল করে কোনও গলি বন্ধ না হয়। উচ্চতা: প্রায় ১,০০০টি মানচিত্রে মাপা; বাকিগুলি উপগ্রহ থেকে অনুমান (Google Open Buildings 2.5D, ২০২৩), যা কলকাতার মাপা বাড়িগুলির ৫৭ শতাংশে ৩ মিটারের মধ্যে মেলে; স্পষ্ট সংকেত না থাকলে ৩ তলা ধরে আঁকা। দাঁড়িয়ে থাকা গাড়ি, দোকান, বারান্দা ও তার মাপা হয়নি। জানালা, ছাদের জলের ট্যাঙ্ক ও ছাদের দাগ দৃশ্যের জন্য, মানচিত্রের তথ্য নয়। গাছ: ৬২৯টি OpenStreetMap-এ যেখানে আছে সেখানেই; বাকিগুলি সবুজ এলাকা বোঝাতে মানচিত্রের বন ও পার্কে সমানভাবে ছড়ানো।",
      lim3: "শুধু পরিকল্পনা ও প্রস্তুতির জন্য। কোনও বাড়ি বা গলির নিরাপত্তা শংসাপত্র নয়।",
      data: "© OpenStreetMap অবদানকারীরা (ODbL), {osm} · Google Open Buildings v3 ও 2.5D (CC BY 4.0) · Microsoft Building Footprints (CDLA Permissive 2.0) · ওয়ার্ড: DataMeet (CC BY-SA) · মানচিত্র: OpenFreeMap",
      verify: (v) => `মানচিত্রের দেওয়ালের মাঝে ৪৫ লক্ষ জিপিইউ রশ্মি দিয়ে প্রতিটি গলি মাপা হয়েছে। এলোমেলোভাবে বাছা ${v.n}টি রশ্মি আবার নিখুঁত ডাবল-প্রিসিশন গণিতে মাপা হয়েছে: ${v.a}টি ${v.mm} মিলিমিটারের মধ্যে মিলেছে` + (v.r ? `; বাকি ${v.r}টি দুই দেওয়ালের মাঝে প্রায় ২ মিলিমিটারের ফাঁক দিয়ে গেছে, ঠিক ২ মিলিমিটারের নিয়মের সীমায়, যেখানে ৩২-বিট ও ৬৪-বিট গণিত আলাদাভাবে গোল করে।` : "।"),
      dispatch: (w) => `রওনা · ওয়ার্ড ${w}`, min: "মিনিট", from: "যেখান থেকে", route: "পথ", hose: "দরজা পর্যন্ত হোস", height: "উচ্চতা", m: "মিটার", km: "কিমি",
      hUnknown: "জানা নেই (৩ তলা দেখানো)", hMapped: "মানচিত্রে মাপা", hSat: "উপগ্রহ থেকে অনুমান", outline: "নকশা", srcs: ["OpenStreetMap", "Google (যন্ত্রে আঁকা)", "Microsoft (যন্ত্রে আঁকা)"], s0: "৩০ মিটারের মধ্যে গাড়ি পৌঁছোয়", s1: "লম্বা হোস লাগবে", s2: "৯০ মিটারের বেশি হোস", noRoute: "গাড়ি চলার পথ পাওয়া যায়নি",
      loading: "রাস্তার জাল লোড হচ্ছে…", skyline: "আকাশরেখা", keys: "W A S D চলা · Q E ঘোরা · R F কাত · Z X ওঠা/নামা",
      nav: { fwd: "সামনে", back: "পিছনে", left: "বাঁয়ে", right: "ডাইনে", turnL: "বাঁদিকে ঘোরা", turnR: "ডানদিকে ঘোরা", tiltU: "উপরে তাকানো", tiltD: "নিচে তাকানো", up: "উপরে ওঠা", down: "নিচে নামা", orbit: "চারপাশে ঘোরা", north: "উত্তর দিকে মুখ" }, ward: "ওয়ার্ড", wb: "বাড়ি", wl: "৩০–৯০ মিটার হোস লাগবে", wf: "৯০ মিটারের বেশি", wd: "সাধারণ সময়", lane: "গলি", clear: "ফাঁকা" },
  };
  const t = (k) => T[lang][k];

  /* ---------- state ---------- */
  let lens = store.get("bt-lens") || "real", tilted = true;
  // Realistic / Risk belongs to Fire Reach; Wards always shows the realistic city
  const lensNow = () => (module === "wards" ? "real" : module === "ground" ? "ground" : module === "flood" ? "flood" : lens);
  const tiltBy = { fire: true, wards: true, ground: true, flood: true };   // both open in 3D; in Wards, 3D off gives the flat street map
  /* ---------- live sky: Kolkata's own clock, the real sun and moon for today's date, live weather ---------- */
  const RAD = Math.PI / 180, IST = 5.5 * 3600e3;
  // low-precision sun and moon (about 1 degree, a few minutes at sunrise and sunset) over Kolkata, 22.57 N 88.36 E
  function astro(ms) {
    const d = ms / 86400000 + 2440587.5 - 2451545.0, e = (23.4397 - 3.6e-7 * d) * RAD;
    const radec = (lon, lat) => ({ ra: Math.atan2(Math.sin(lon) * Math.cos(e) - Math.tan(lat) * Math.sin(e), Math.cos(lon)),
      dec: Math.asin(Math.sin(lat) * Math.cos(e) + Math.cos(lat) * Math.sin(e) * Math.sin(lon)) });
    const g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    const S = radec((q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, 0);
    const L = (218.316 + 13.176396 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.229350 * d) * RAD;
    const Mo = radec(L + 6.289 * RAD * Math.sin(M), 5.128 * RAD * Math.sin(F)), md = 385001 - 20905 * Math.cos(M);
    const lst = (280.16 + 360.9856235 * d + 88.36) * RAD, la = 22.57 * RAD;
    const hz = (o) => { const H = lst - o.ra;
      return { el: Math.asin(Math.sin(la) * Math.sin(o.dec) + Math.cos(la) * Math.cos(o.dec) * Math.cos(H)) / RAD,
        az: Math.atan2(-Math.sin(H) * Math.cos(o.dec), Math.cos(la) * Math.sin(o.dec) - Math.sin(la) * Math.cos(o.dec) * Math.cos(H)) }; };
    const phi = Math.acos(Math.sin(S.dec) * Math.sin(Mo.dec) + Math.cos(S.dec) * Math.cos(Mo.dec) * Math.cos(S.ra - Mo.ra));
    const inc = Math.atan2(149598000 * Math.sin(phi), md - 149598000 * Math.cos(phi));
    return { sun: hz(S), moon: hz(Mo), lit: (1 + Math.cos(inc)) / 2 };
  }
  // light travels from the sky towards the ground: x east, y north, z up
  const lightDir = (o) => [-Math.sin(o.az) * Math.cos(o.el * RAD), -Math.cos(o.az) * Math.cos(o.el * RAD), -Math.max(Math.sin(o.el * RAD), 0.05)];
  const istHour = (ms) => { const d = new Date(ms + IST); return d.getUTCHours() + d.getUTCMinutes() / 60; };
  const istMidnight = (ms) => ms - ((ms + IST) % 86400000);
  const autoMode = (ms) => (astro(ms).sun.el < -0.833 ? "night" : "day");   // night from sunset to sunrise
  // live: the clock follows now; locked: Day or Night was chosen by hand
  let live = true, locked = false, when = Date.now(), wx = null;
  // the date of the OpenStreetMap data behind the model (docs/data/snapshot.json, written by each weekly rebuild)
  let osmStamp = "2026-12-02T15:01:19Z";
  const osmDay = () => new Intl.DateTimeFormat(lang === "bn" ? "bn-IN" : "en-IN", { day: "numeric", month: lang === "bn" ? "long" : "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(osmStamp));
  let mode = autoMode(when), hour = istHour(when);
  let scenStamp = 0, W = null, X = null, module = ["wards", "ground", "flood"].includes(store.get("bt-mod")) ? store.get("bt-mod") : "fire";
  tilted = tiltBy[module];   // X: the what-if simulator (whatif.js)   // the Wards module (wards.js) and which module is open
  const chunks = [];            // loaded building chunks
  let boroughsGeo = null, lanes = null, stations = null, wardsGeo = null, graph = null, graphLoading = null, trees = null, glints = null;
  let trip = null, sel = null;  // current dispatch, selected building
  let gm = null, gmInfo = null, gmLoading = null, gmSel = null;   // Ground Motion: values, summary, loading, tapped building
  let fl = null, flInfo = null, flLoading = null, flSel = null;   // Flood: depths and hours, summary, loading, tapped building
  // the three vehicles, as in tools/vehicles.py: width, clear lane needed, tight below, may use footpaths
  const VEH = { engine: { w: 2.5, need: 3.0, tight: 3.5, foot: false }, tender: { w: 2.0, need: 2.5, tight: 3.0, foot: false }, bike: { w: 0.9, need: 1.5, tight: 2.0, foot: true } };
  let vehicle = VEH[store.get("bt-veh")] ? store.get("bt-veh") : "engine";
  const V = (c) => c.V[vehicle];
  let laneCache = { key: "", data: null };
  function laneData() {                               // the lanes that are narrow or tight for the chosen vehicle
    if (!lanes) return null;
    if (laneCache.key !== vehicle) {
      const v = VEH[vehicle];
      laneCache = { key: vehicle, data: vehicle === "engine" ? lanes : lanes.filter((d) => d.w < v.tight).map((d) => ({ ...d, state: d.w < v.need ? "narrow" : "tight" })) };
    }
    return laneCache.data;
  }
  const data = {};

  const gunzip = (url) => fetch(url).then((r) => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const json = (f) => fetch("data/" + f).then((r) => r.json());

  /* ---------- map + deck ---------- */
  const linked = /view=|ward=/.test(location.hash), linkedView = /view=/.test(location.hash);   // checked before the map writes its own view into the address
  // Wards always uses the full street map (every shop, stop and street name); Fire Reach uses a light or dark base
  function styleUrl() { return module === "wards" ? STYLE.day : STYLE[mode]; }
  // a full style change (not a diff) only when the base map changes, so "style.load" fires and our layers are added back;
  // otherwise only the colours change. The buildings, light and shadows never wait for the basemap.
  function restyle() { const u = styleUrl(); if (u !== curStyle) { curStyle = u; map.setStyle(u, { diff: false }); } else applyTheme(); draw(); }
  let curStyle = styleUrl();
  const map = new maplibregl.Map({ container: "map", style: curStyle, center: [88.355, 22.565], zoom: 12.2, pitch: tilted ? 35 : 0, bearing: -12,
    maxPitch: 85, maxBounds: [[87.9, 22.2], [88.8, 22.9]], attributionControl: { compact: true }, hash: "view" });
  window.btMap = map;
  const mapReady = new Promise((ok) => map.once("load", ok));   // the "load" event fires once; map.loaded() stays false while tiles stream in
  map.keyboard.disable();   // the movement controls below handle the keyboard
  const tooltip = (info) => { const { layer, object } = info; if (W) { const w = W.tooltip(info); if (w) return w; }
    return layer && layer.id === "lanes" && object ? `${object.name || t("lane")} · ${num(object.w)} ${t("m")} ${t("clear")}` : null; };
  // Fire Reach draws the 3D city over the map, with real sun shadows. Wards draws it inside the map, under the map's
  // own labels, so every place icon, street and area name stays readable above the 3D buildings, as on everyday map apps.
  const inside = () => module === "wards";
  let overlayInside = inside(), overlay = null;
  function makeOverlay() { overlayInside = inside(); overlay = new MapboxOverlay({ interleaved: overlayInside, layers: [], pickingRadius: 4, getTooltip: tooltip });
    map.addControl(overlay); window.btDeck = overlay; }
  makeOverlay();
  function swapOverlay() { if (overlayInside === inside()) return; map.removeControl(overlay); makeOverlay(); effectKey = ""; liveLight = null; }
  // where the map's labels begin: everything from here on is a label, drawn above the 3D city
  function labelsStart() {
    let st; try { st = map.getStyle(); } catch { return undefined; } if (!st) return undefined;
    const L = st.layers; let i = L.length;
    while (i > 0 && (L[i - 1].type === "symbol" || /^(ward-|borough-|glints|housenumber)/.test(L[i - 1].id))) i--;
    while (i < L.length && L[i].type !== "symbol") i++;
    return L[i] ? L[i].id : undefined;
  }
  // deck layers that belong under the labels (the city itself); markers, routes and ward numbers stay on top
  const ONTOP = /^(beam|pin|ring|route|trip|engine|hose|water-|st$|st-halo|wlabels|wcol-labels|sel)/;

  // the sun for any hour of the chosen day (kept for the console and other modules)
  window.btSun = (h) => { const o = astro(istMidnight(when) + h * 3600e3).sun; return { dir: lightDir(o), el: o.el }; };
  const cloud = () => (wx ? (wx.fog ? 1 : wx.cloud / 100) : 0);   // 0 clear .. 1 overcast or fog
  function lighting() {
    const A = astro(when), c = cloud();
    if (mode === "night") {
      // the real moon, as bright as tonight's phase; when it is below the horizon a faint sky light keeps the city readable.
      // Day and night keep the same kind of lights, since deck.gl cannot switch a shadow-casting light on or off once it has drawn
      const up = A.moon.el > 2, k = up ? A.lit * (1 - 0.7 * c) : 0;
      return new LightingEffect({ amb: new AmbientLight({ color: [150, 165, 210], intensity: 1.1 + 0.3 * k }),
        moon: new DirectionalLight({ direction: up ? lightDir(A.moon) : [0.6, 0.9, -0.8], color: [170, 190, 235], intensity: 0.3 + 0.6 * k, _shadow: true }) });
    }
    const s = A.sun, low = Math.max(0, Math.min(1, s.el / 25));             // warmer, softer light near sunrise and sunset
    const sun = new DirectionalLight({ direction: lightDir(s), color: [255, 228 + 18 * low, 196 + 34 * low], intensity: (0.9 + 0.8 * low) * (1 - 0.45 * c), _shadow: true });
    return new LightingEffect({ amb: new AmbientLight({ color: [255, 250, 242], intensity: 0.95 + 0.25 * c }), sun });
  }

  function styleSky() {   // the sky greys under cloud and fog
    const c = cloud(), mix = (a, b) => "#" + [0, 2, 4].map((k) => Math.round(parseInt(a.substr(k + 1, 2), 16) * (1 - c) + parseInt(b.substr(k + 1, 2), 16) * c).toString(16).padStart(2, "0")).join("");
    if (mode === "day") try { map.setSky({ "sky-color": mix("#9cc4e4", "#b9bec4"), "horizon-color": mix("#f3ead8", "#dcdad4"), "fog-color": mix("#e9e2d2", "#d6d4cf"), "sky-horizon-blend": .6, "horizon-fog-blend": .7, "fog-ground-blend": .55, "atmosphere-blend": 0 }); } catch {}
    else try { map.setSky({ "sky-color": "#05070c", "horizon-color": "#1d2a44", "fog-color": "#0d1117", "sky-horizon-blend": .5, "horizon-fog-blend": .6, "fog-ground-blend": .5, "atmosphere-blend": 0 }); } catch {}
  }
  function styleBase() {
    for (const l of map.getStyle().layers) {
      const sl = l["source-layer"] || "";
      if (sl === "building" || /building/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
      if (sl === "boundary") map.setLayoutProperty(l.id, "visibility", "none");
    }
    styleSky();
    if (wardsGeo && !map.getSource("wards")) {
      map.addSource("wards", { type: "geojson", data: wardsGeo, promoteId: "ward" });
      map.addLayer({ id: "ward-hit", type: "fill", source: "wards", paint: { "fill-color": "#000", "fill-opacity": 0 } });
      map.addLayer({ id: "ward-line", type: "line", source: "wards", paint: { "line-color": mode === "day" ? "#5a4a3a" : "#8fa3c4", "line-opacity": .35, "line-width": 1 } });
    }
  }

  /* ---------- each module has its own map design (day and night) ----------
     Fire Reach: a cool, toned-down "operations" map, so narrow lanes, stations and water stand out.
     Wards: a warm civic atlas, each of the 16 boroughs softly tinted, bolder ward lines. The basemap's own colours are
     recoloured from the style's originals, so switching module or day/night never compounds. */
  const THEME = {
    fire: { day: { h: 214, s: .09, l: [.50, .975], text: .35, water: "#9fb4c9", park: [150, .12] },
            night: { h: 220, s: .10, l: [.035, .40], text: .3, water: "#0c1b2a", park: [160, .10] } },
    wards: { day: { h: 36, s: .32, l: [.55, .985], text: .55, water: "#9ccbd2", park: [92, .30] },
             night: { h: 232, s: .30, l: [.06, .46], text: .5, water: "#152a4f", park: [165, .22] } },
    // Ground Motion: a quiet grey base, so the red and blue of the buildings read clearly
    ground: { day: { h: 40, s: .04, l: [.56, .98], text: .38, water: "#b4c3cf", park: [120, .06] },
              night: { h: 220, s: .05, l: [.04, .34], text: .3, water: "#0d1824", park: [150, .05] } },
    // Flood: a warm, quiet base, so the blues of the water read clearly
    flood: { day: { h: 35, s: .05, l: [.58, .98], text: .38, water: "#8fb0cc", park: [110, .06] },
             night: { h: 225, s: .06, l: [.04, .34], text: .3, water: "#0e2033", park: [150, .05] } },
  };
  // Wards: a full street map in the familiar style of everyday map apps; [day, night]
  const G = [
    [/^background$/, "background-color", ["#f5f3ef", "#1d2533"]],
    [/^landuse_residential$/, "fill-color", ["#f1eee9", "#212a38"]],
    [/^(park|landcover_grass)$/, "fill-color", ["#cdeac0", "#1d3a2d"]], [/^park_outline$/, "line-color", ["#b9e0a8", "#24473a"]],
    [/^park$/, "fill-outline-color", ["#b9e0a8", "#24473a"]],
    [/^landcover_wood$/, "fill-color", ["#bfe3ae", "#1a3528"]], [/^landuse_(pitch|track)$/, "fill-color", ["#d4eec2", "#22402f"]],
    [/^landuse_cemetery$/, "fill-color", ["#d5e7cd", "#22342b"]], [/^landuse_hospital$/, "fill-color", ["#fde3e1", "#3a2630"]],
    [/^landuse_school$/, "fill-color", ["#f2e9cf", "#332f28"]], [/^landcover_sand$/, "fill-color", ["#f5ebc8", "#383427"]],
    [/^aeroway_fill$/, "fill-color", ["#e7e6ee", "#2a3140"]], [/^aeroway_(runway|taxiway)$/, "line-color", ["#ffffff", "#3a4354"]],
    [/^(water|waterway_.*)$/, "fill-color", ["#9fd0f5", "#16273f"]], [/^waterway_/, "line-color", ["#9fd0f5", "#16273f"]],
    [/^building$/, "fill-color", ["#e9e6e1", "#2a3342"]], [/^building$/, "fill-outline-color", ["#d9d5cf", "#323c4d"]],
    [/motorway.*casing/, "line-color", ["#e3a43a", "#5a4524"]], [/motorway/, "line-color", ["#f8c967", "#8a6a33"]],
    [/(trunk_primary|_link).*casing/, "line-color", ["#eec26a", "#4e4028"]], [/(trunk_primary|_link)/, "line-color", ["#fde293", "#6c5833"]],
    [/secondary_tertiary.*casing/, "line-color", ["#d9d3c4", "#2a3341"]], [/secondary_tertiary/, "line-color", ["#ffffff", "#414c5e"]],
    [/(minor|street|service_track).*casing/, "line-color", ["#dbd8d1", "#262e3b"]], [/(minor|street|service_track)/, "line-color", ["#ffffff", "#353f50"]],
    [/path_pedestrian.*casing/, "line-color", ["#e2ddd3", "#2b3340"]], [/path_pedestrian/, "line-color", ["#f7f4ee", "#3a4355"]],
    [/rail/, "line-color", ["#b3b3b3", "#4d5567"]],
    [/^(water_name|waterway_line_label)/, "text-color", ["#3a78b5", "#7fb1e3"]],
    [/^highway-name/, "text-color", ["#5f6368", "#b3bccb"]],
    [/^(label_|airport)/, "text-color", ["#3c4043", "#d8dee8"]],
    [/./, "text-halo-color", ["#ffffff", "#1d2533"]],
  ];
  // place names coloured by kind, as on everyday map apps: food orange, shops blue, health red, learning brown, parks green
  const POI_COL = (d) => ["match", ["get", "class"],
    ["restaurant", "fast_food", "cafe", "bar", "beer", "ice_cream", "bakery"], d ? "#f0a15c" : "#c5511a",
    ["shop", "grocery", "clothing_store", "jewelry", "mobile_phone", "convenience", "supermarket", "furniture", "florist", "hardware", "books", "gift", "music", "optician", "shoes", "stationery", "electronics", "alcohol_shop", "car", "bicycle", "laundry", "hairdresser", "beauty", "marketplace"], d ? "#8ab4f8" : "#1a6fd6",
    ["hospital", "pharmacy", "doctors", "dentist", "clinic", "veterinary"], d ? "#f28b82" : "#d93025",
    ["school", "college", "university", "library", "kindergarten"], d ? "#c9a68a" : "#7a5236",
    ["park", "garden", "playground", "pitch", "sports_centre", "stadium", "zoo"], d ? "#81c995" : "#188038",
    ["bus", "railway", "rail", "ferry_terminal", "airport", "fuel", "parking"], d ? "#8ab4f8" : "#3367d6",
    ["place_of_worship", "town_hall", "police", "fire_station", "post", "bank", "museum", "attraction", "cinema", "theatre", "hotel", "lodging"], d ? "#c5cad3" : "#5f6368",
    d ? "#b3bccb" : "#5f6368"];
  const PAINT = ["background-color", "fill-color", "fill-outline-color", "line-color", "text-color", "text-halo-color", "circle-color"];
  const OWN = /^(ward-|borough-|glints|housenumber)/;
  let orig = {};   // the style's own paint values, read once per style load
  function parseColor(c) {
    if (typeof c !== "string") return null;
    let m = c.match(/^#([0-9a-f]{3,8})$/i);
    if (m) { let h = m[1]; if (h.length <= 4) h = [...h].map((x) => x + x).join("");
      return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255).concat(h.length === 8 ? parseInt(h.substr(6, 2), 16) / 255 : 1); }
    m = c.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?\s*\)$/i);
    if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, m[4] == null ? 1 : parseFloat(m[4]) / (m[4].endsWith("%") ? 100 : 1)];
    m = c.match(/^hsla?\(\s*([\d.]+)(?:deg)?[ ,]+([\d.]+)%[ ,]+([\d.]+)%(?:[ ,/]+([\d.]+%?))?\s*\)$/i);
    if (m) { const [r, g, b] = hsl2rgb(+m[1], m[2] / 100, m[3] / 100); return [r, g, b, m[4] == null ? 1 : parseFloat(m[4]) / (m[4].endsWith("%") ? 100 : 1)]; }
    return null;
  }
  function hsl2rgb(h, s, l) { const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); }
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const css = ([r, g, b], a) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${+a.toFixed(3)})`;
  function recolor(v, fn) {
    if (Array.isArray(v)) return v.map((x) => recolor(x, fn));
    const c = parseColor(v); return c ? fn(c) : v;
  }
  function applyTheme() {
    const st = map.getStyle(); if (!st) return;
    const th = THEME[module][mode], dark = mode === "night";
    document.body.dataset.module = module;
    for (const l of st.layers) {
      if (OWN.test(l.id)) continue;
      const green = /park|wood|grass|garden|pitch|cemetery|golf|forest|scrub/.test(l.id + (l["source-layer"] || "")) && l.type === "fill";
      const water = l["source-layer"] === "water" || l["source-layer"] === "waterway" || /^water/.test(l.id);
      if (module === "wards" && /^poi/.test(l.id)) {
        try { map.setPaintProperty(l.id, "text-color", POI_COL(dark)); map.setPaintProperty(l.id, "text-halo-color", dark ? "#1d2533" : "#ffffff"); } catch {}
        continue;
      }
      for (const p of PAINT) {
        const key = l.id + "|" + p;
        if (!(key in orig)) { const v = l.paint && l.paint[p]; if (v === undefined) continue; orig[key] = v; }
        let fn;
        if (module === "wards") {
          const r = G.find(([re, pp]) => pp === p && re.test(l.id));
          if (r) { const want = parseColor(r[2][dark ? 1 : 0]); fn = (c) => css(want, c[3]); }
          else if (p === "text-color") fn = (c) => css(dark ? [.82, .85, .9] : [.3, .32, .35], c[3]);
          else fn = (c) => { const L = lum(c); return css(dark ? hsl2rgb(220, .18, .1 + .25 * L) : hsl2rgb(40, .12, .55 + .43 * L), c[3]); };
          try { map.setPaintProperty(l.id, p, recolor(orig[key], fn)); } catch {}
          continue;
        }
        if (water && p !== "text-color" && p !== "text-halo-color") fn = (c) => css(parseColor(th.water), c[3]);
        else if (p === "text-color") fn = (c) => css(hsl2rgb(th.h, th.s * .6, dark ? .62 + .3 * lum(c) : th.text * lum(c) + .12), c[3]);
        else if (p === "text-halo-color") fn = (c) => css(hsl2rgb(th.h, th.s * .4, dark ? .08 : .96), c[3]);
        else if (green) fn = (c) => css(hsl2rgb(th.park[0], th.park[1], th.l[0] + (th.l[1] - th.l[0]) * lum(c)), c[3]);
        else fn = (c) => css(hsl2rgb(th.h, th.s, th.l[0] + (th.l[1] - th.l[0]) * lum(c)), c[3]);
        try { map.setPaintProperty(l.id, p, recolor(orig[key], fn)); } catch {}
      }
    }
    // Wards: the 16 boroughs, each softly tinted; bolder ward lines
    const wardsOn = module === "wards";
    if (boroughsGeo && !map.getSource("boroughs")) {
      map.addSource("boroughs", { type: "geojson", data: boroughsGeo });
      const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"];
      const col = (i, d) => `hsl(${(i * 137.5 + 20) % 360}, ${d ? 40 : 62}%, ${d ? 42 : 70}%)`;
      map.addLayer({ id: "borough-fill", type: "fill", source: "boroughs", paint: { "fill-opacity": 0,
        "fill-color": ["match", ["get", "borough"], ...ROMAN.flatMap((r, i) => [r, col(i, false)]), "#ccc"] } }, map.getLayer("ward-hit") ? "ward-hit" : undefined);
      map.__bcol = { day: ["match", ["get", "borough"], ...ROMAN.flatMap((r, i) => [r, col(i, false)]), "#ccc"],
                     night: ["match", ["get", "borough"], ...ROMAN.flatMap((r, i) => [r, col(i, true)]), "#333"] };
    }
    if (map.getLayer("borough-fill")) {
      map.setPaintProperty("borough-fill", "fill-color", map.__bcol[mode]);
      // a soft tint for the city view, fading out at street level so the street map stays clean
      map.setPaintProperty("borough-fill", "fill-opacity", wardsOn ? ["interpolate", ["linear"], ["zoom"], 11, dark ? .2 : .26, 13.5, dark ? .1 : .14, 15, 0] : 0);
    }
    if (map.getLayer("ward-line")) {
      map.setPaintProperty("ward-line", "line-color", wardsOn ? (dark ? "#9db7ff" : "#3d4f7a") : (dark ? "#8fa3c4" : "#5a4a3a"));
      map.setPaintProperty("ward-line", "line-opacity", wardsOn ? .7 : .35);
      map.setPaintProperty("ward-line", "line-width", wardsOn ? ["interpolate", ["linear"], ["zoom"], 11, 1.2, 15, 2.4] : 1);
    }
    if (map.getLayer("glints")) map.setPaintProperty("glints", "circle-color", dark ? "#ffcf7a" : "#ffffff");
    flatBase();
    const first = labelsStart();
    if (first) for (const id of ["borough-fill", "ward-hit", "ward-line", "glints"]) if (map.getLayer(id)) try { map.moveLayer(id, first); } catch {}
    // house numbers when zoomed right in (Wards)
    if (!map.getLayer("housenumber") && map.getSource("openmaptiles")) try {
      map.addLayer({ id: "housenumber", type: "symbol", source: "openmaptiles", "source-layer": "housenumber", minzoom: 17,
        layout: { "text-field": ["get", "housenumber"], "text-font": ["Noto Sans Regular"], "text-size": 10.5 } });
    } catch {}
    if (map.getLayer("housenumber")) {
      map.setLayoutProperty("housenumber", "visibility", module === "wards" ? "visible" : "none");
      map.setPaintProperty("housenumber", "text-color", dark ? "#8a95a6" : "#7a7f87"); map.setPaintProperty("housenumber", "text-halo-color", dark ? "#1d2533" : "#ffffff");
      map.setPaintProperty("housenumber", "text-halo-width", 1.2);
    }
  }
  // Wards, seen from above: a full flat street map (its own flat buildings, every place and street name readable);
  // press 3D for the city in 3D. Fire Reach always shows the 3D city.
  const flatMap = () => module === "wards" && !tilted;
  function flatBase() {
    try { if (!map.getStyle()) return; } catch { return; }
    const flat = flatMap(), wards = module === "wards";
    const vis = (id, on) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
    vis("building", flat);
    if (map.getLayer("building")) map.setLayerZoomRange("building", 13, 24);   // the style stops flat buildings at 14 (it draws 3D above)
    const zr = { poi_r1: wards ? 13 : 15, poi_r7: wards ? 14 : 16, poi_r20: wards ? 15 : 17, "highway-name-minor": wards ? 14 : 15, "highway-name-path": wards ? 15 : 15.5 };
    for (const id in zr) if (map.getLayer(id)) map.setLayerZoomRange(id, zr[id], 24);
  }
  function addWater() {
    if (!glints || !map.getStyle() || map.getSource("glints")) return;   // the style can be ready while tiles still stream in
    for (const l of map.getStyle().layers) if (l.type === "fill" && l["source-layer"] === "water")
      try { map.setPaintProperty(l.id, "fill-color", THEME[module][mode].water); } catch {}
    map.addSource("glints", { type: "geojson", data: glints });
    map.addLayer({ id: "glints", type: "circle", source: "glints", minzoom: 12, paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, ["*", ["get", "s"], 0.8], 16, ["*", ["get", "s"], 2.6], 18, ["*", ["get", "s"], 4]],
      "circle-color": mode === "day" ? "#ffffff" : "#ffcf7a", "circle-blur": 0.7, "circle-opacity": 0 } });
  }
  let shimmerT = 0;
  setInterval(() => {
    if (document.hidden || !map.getLayer("glints") || map.getZoom() < 12) return;
    shimmerT += 0.35;
    const wave = ["max", 0, ["sin", ["+", ["get", "ph"], ["*", shimmerT, ["get", "s"]]]]];
    map.setPaintProperty("glints", "circle-opacity", ["*", mode === "day" ? 0.9 : 0.75, ["^", wave, 6]]);
  }, 90);
  map.on("style.load", () => { orig = {}; styleBase(); addWater(); applyTheme(); draw(); });

  /* ---------- building chunks ---------- */
  function parseChunk(buf) {
    const u = new Uint32Array(buf, 0, 2), n = u[0], m = u[1]; let o = 8;
    const pos = new Float32Array(buf, o, m * 2); o += m * 8;
    const starts = new Uint32Array(buf, o, n + 1); o += (n + 1) * 4;
    const H = new Float32Array(buf, o, n); o += n * 4;
    const hose = new Float32Array(buf, o, n); o += n * 4;
    const drive = new Float32Array(buf, o, n); o += n * 4;
    const hend = new Float32Array(buf, o, n * 2); o += n * 8;
    const ward = new Uint16Array(buf, o, n); o += n * 2;
    const band = new Uint8Array(buf, o, n); o += n;
    const st = new Uint8Array(buf, o, n); o += n;
    const src = new Uint8Array(buf, o, n); o += n; const hs = new Uint8Array(buf, o, n);   // outline source; height source
    const tone = new Uint8Array(n); for (let i = 0; i < n; i++) tone[i] = ((i * 2654435761) >>> 0) % PLASTER.length;
    return { n, pos, starts, H, ward, tone, src, hs, V: { engine: { hose, drive, hend, band, st } }, data: { length: n, startIndices: starts, attributes: { getPolygon: { value: pos, size: 2 } } } };
  }
  // the small tender, the fire bike and the nearest water, in the same building order (tools/vehicles.py)
  function parseExtra(buf, c) {
    const n = new Uint32Array(buf, 0, 1)[0]; let o = 4;
    const f = (k) => { const a = new Float32Array(buf, o, k); o += k * 4; return a; };
    const tender = { hose: f(n), drive: f(n), hend: f(2 * n) }, bike = { hose: f(n), drive: f(n), hend: f(2 * n) };
    c.wm = f(n); c.wpt = f(2 * n);
    tender.st = new Uint8Array(buf, o, n); o += n; bike.st = new Uint8Array(buf, o, n); o += n; c.wk = new Uint8Array(buf, o, n);
    for (const v of [tender, bike]) { v.band = new Uint8Array(n); for (let i = 0; i < n; i++) v.band[i] = v.hose[i] <= 30 ? 0 : v.hose[i] <= 90 ? 1 : 2; }
    Object.assign(c.V, { tender, bike }); return c;
  }
  // building chunks in or next to the view (used for which chunks cast shadows)
  function nearView(c) {
    const vb = map.getBounds(), m_ = 0.02, [w, s, e, n] = data.index.chunks[c.k].bbox;
    return !(e < vb.getWest() - m_ || w > vb.getEast() + m_ || n < vb.getSouth() - m_ || s > vb.getNorth() + m_);
  }
  const street = () => map.getZoom() >= 13.5;   // trees, hydrants and street detail
  const city = () => map.getZoom() >= 10.5;     // buildings: the whole skyline from a city-wide view down to the street
  const detail = () => map.getZoom() >= 14;     // window and wall shading, where they can be seen
  function loadVisible() {
    if (!data.index || !city()) return;
    const b = map.getBounds(), pad = 0.01, mc = map.getCenter();
    // the chunks in view, nearest to the centre of the screen first
    data.index.chunks.map((c, k) => [c, k]).filter(([c, k]) => {
      const [w, s, e, n] = c.bbox;
      return chunks[k] === undefined && !(e < b.getWest() - pad || w > b.getEast() + pad || n < b.getSouth() - pad || s > b.getNorth() + pad);
    }).sort((p, q) => Math.hypot((p[0].bbox[0] + p[0].bbox[2]) / 2 - mc.lng, (p[0].bbox[1] + p[0].bbox[3]) / 2 - mc.lat)
                    - Math.hypot((q[0].bbox[0] + q[0].bbox[2]) / 2 - mc.lng, (q[0].bbox[1] + q[0].bbox[3]) / 2 - mc.lat)).forEach(([c, k]) => {
      chunks[k] = null;
      Promise.all([gunzip("data/" + c.file + ".gz"), gunzip("data/" + c.file.replace("b", "v") + ".gz")])
        .then(([a, x]) => { const c = Object.assign(parseExtra(x, parseChunk(a)), { k }); c.tanks = tanksFor(c); c.stairs = stairsFor(c); chunks[k] = c; draw(); });
    });
  }
  let viewKey = "";
  // redraw when the view crosses a level of detail (shadow strength changes in steps of a fifth of a zoom level)
  map.on("moveend", () => { loadVisible(); const k = [city(), street(), detail(), W && W.hideBuildings(), map.getZoom() < 14, map.getZoom() < 15.6, map.getZoom() >= 15, shadowAlpha(), Math.round(map.getZoom() * 2), chunks.filter((c) => c && nearView(c)).map((c) => c.k)].join();
    if (k !== viewKey) { viewKey = k; draw(); } });

  /* ---------- layers ---------- */
  const ELEV = (c) => (_, { index }) => (c.H[index] > 0 ? c.H[index] : 9.6);
  function buildingColor(c) {
    let f;
    const S = X && X.scen(c);                         // what-if: the bands after the widened lanes; newly reached buildings in teal
    if (lensNow() === "ground") { const g = gmOf(c); f = (_, { index }) => gmColor(g ? g[index] : -128); }
    else if (lensNow() === "flood") { const g = flOf(c); f = (_, { index }) => flColor(g ? g.d[index] : 255); }
    else if (lensNow() === "risk") { const b = S ? S.band : V(c).band; f = (_, { index }) => [...BAND[b[index]], 255]; }
    else if (mode === "night") f = (_, { index }) => { const p = PLASTER[c.tone[index]]; return [p[0] * .26 + 14, p[1] * .26 + 16, p[2] * .26 + 24, 255]; };
    else f = (_, { index }) => [...PLASTER[c.tone[index]], 255];
    if (S) { const f0 = f; f = (o, p) => (S.imp[p.index] ? [64, 224, 208, 255] : f0(o, p)); }
    // focus: the chosen wards keep their colour, the rest of the city turns to grey
    const spot = W && W.spot();
    if (!spot) return f;
    const g = mode === "night" ? [26, 30, 40] : [146, 152, 162];
    return (o, p) => { const w = c.ward[p.index], k = w >= 142 && w <= 144 ? 142 : w, x = f(o, p);
      if (spot.has(k)) return lensNow() === "risk" ? x : [Math.min(255, x[0] * 1.06 + 6), Math.min(255, x[1] * 1.0 + 2), x[2] * .9, 255];   // a touch warmer, as if lit
      return [x[0] * .12 + g[0] * .88, x[1] * .12 + g[1] * .88, x[2] * .12 + g[2] * .88, 255]; };
  }
  const spotKey = () => { const s = W && W.spot(); return s ? [...s].join() : ""; };
  function layers(now) {
    const L = [];
    // a ground plane that receives the buildings' shadows
    if (mode === "day" && !overlayInside) L.push(new SolidPolygonLayer({ id: "ground", data: [{ p: [[88.18, 22.38], [88.52, 22.38], [88.52, 22.68], [88.18, 22.68]] }],
      getPolygon: (d) => d.p, getFillColor: [0, 0, 0, 0] }));
    // only the building chunks in and next to the view cast shadows: deck.gl draws every caster into one shadow map
    // stretched over the whole view, and distant chunks would darken every wall through it
    for (const c of chunks) {
      if (!c) continue;
      L.push(new SolidPolygonLayer({ id: "b" + c.k, shadowEnabled: nearView(c), data: c.data, _normalize: false, _windingOrder: "CCW", extruded: tilted, wireframe: false,
        coordinateSystem: COORDINATE_SYSTEM.LNGLAT_OFFSETS, coordinateOrigin: [O[0], O[1], 0],
        getElevation: ELEV(c), getFillColor: buildingColor(c), pickable: true, autoHighlight: !(W && W.spot() && module === "wards"),
        extensions: lensNow() === "real" && tilted && detail() ? [WIN[mode]] : [],
        highlightColor: [255, 106, 61, 200], material: { ambient: .55, diffuse: .6, shininess: 18, specularColor: [36, 36, 36] }, visible: city() && !(W && W.hideBuildings()) && !flatMap(),
        updateTriggers: { getFillColor: [lensNow(), mode, vehicle, spotKey(), X && X.any() && !!c.S, scenStamp, !!gm, !!fl] } }));
    }
    if (tilted && lensNow() === "real" && map.getZoom() >= 15 && !(W && W.hideBuildings()) && !flatMap()) for (const c of chunks) {
      if (!c || !c.tanks.n) continue;
      const T = c.tanks;
      L.push(new SimpleMeshLayer({ id: "tanks" + c.k, data: T.data, shadowEnabled: nearView(c), mesh: TANK, coordinateSystem: COORDINATE_SYSTEM.LNGLAT_OFFSETS, coordinateOrigin: [O[0], O[1], 0],
        getPosition: (_, { index: i }) => [T.pos[2 * i], T.pos[2 * i + 1], T.h[i]], getScale: [1.25, 1.25, 1.2],
        getColor: (_, { index: i }) => T.white[i] ? (mode === "night" ? [70, 72, 76] : [226, 226, 220]) : (mode === "night" ? [14, 15, 17] : [38, 40, 44]),
        updateTriggers: { getColor: mode }, material: { ambient: .5, diffuse: .65, shininess: 30, specularColor: [60, 60, 60] } }));
      const S = c.stairs;
      if (S && S.n) L.push(new SimpleMeshLayer({ id: "stairs" + c.k, data: S.data, shadowEnabled: nearView(c), mesh: BOX, coordinateSystem: COORDINATE_SYSTEM.LNGLAT_OFFSETS, coordinateOrigin: [O[0], O[1], 0],
        getPosition: (_, { index: i }) => [S.pos[2 * i], S.pos[2 * i + 1], S.h[i]], getScale: [3.0, 2.6, 2.5], getOrientation: (_, { index: i }) => [0, -S.yaw[i], 0],
        getColor: mode === "night" ? [52, 54, 60] : [208, 200, 186], updateTriggers: { getColor: mode }, material: { ambient: .55, diffuse: .6, shininess: 8, specularColor: [20, 20, 20] } }));
      if (map.getZoom() >= 16 && nearView(c)) L.push(new PathLayer({ id: "rims" + c.k, data: rimsFor(c), _pathType: "loop", getWidth: 0.45, widthUnits: "meters", widthMinPixels: 0.5,
        billboard: false, coordinateSystem: COORDINATE_SYSTEM.LNGLAT_OFFSETS, coordinateOrigin: [O[0], O[1], 0], shadowEnabled: false,
        getColor: mode === "night" ? [64, 68, 78] : [226, 220, 206], updateTriggers: { getColor: mode } }));
    }
    if (trees && tilted) {
      const T = trees, at = (_, { index: i }) => [T.pos[2 * i], T.pos[2 * i + 1], 0], size = (_, { index: i }) => [T.h[i], T.h[i], T.h[i]];
      const leaf = mode === "night" ? (_, { index: i }) => [28 + (i * 37) % 18, 52 + (i * 53) % 22, 44 + (i * 29) % 16]
                                    : (_, { index: i }) => [62 + (i * 37) % 40, 118 + (i * 53) % 45, 58 + (i * 29) % 30];
      const common = { data: T.data, coordinateSystem: COORDINATE_SYSTEM.LNGLAT_OFFSETS, coordinateOrigin: [O[0], O[1], 0], getPosition: at, getScale: size,
        visible: street(), material: { ambient: .5, diffuse: .6, shininess: 8, specularColor: [20, 30, 20] } };
      L.push(new SimpleMeshLayer({ id: "trunks", mesh: TREE.trunk, getColor: mode === "night" ? [40, 32, 26] : [110, 82, 58], ...common }));
      L.push(new SimpleMeshLayer({ id: "crowns", mesh: TREE.crown, getColor: leaf, updateTriggers: { getColor: mode }, ...common }));
    }
    let lanesV = (W && W.hideBuildings()) || flatMap() || module === "ground" || module === "flood" ? null : laneData();
    const sp = W && W.spot();
    if (lanesV && X && X.any()) lanesV = lanesV.filter((d) => !X.changed(d));   // widened lanes are drawn by the simulator
    if (lanesV && sp) {                                // in focus, only the chosen wards' lanes glow
      for (const d of lanesV) if (d.wd === undefined) { const m = d.path[d.path.length >> 1], w = W.wardAt(m); d.wd = w == null ? -1 : w; }
      lanesV = lanesV.filter((d) => sp.has(d.wd));
    }
    if (lanesV) {
      const glow = lensNow() === "risk" || mode === "night";
      // lanes thin out and fade with distance, so the skyline shows from far away and the lanes stand out up close
      const f = Math.max(0.22, Math.min(1, (map.getZoom() - 11.5) / 3)), fa = Math.max(0.5, f);
      L.push(new PathLayer({ id: "lanes-glow", data: lanesV, getPath: (d) => d.path, getColor: (d) => d.state === "narrow" ? [255, 77, 61, (glow ? 90 : 45) * f] : [255, 181, 71, (glow ? 70 : 30) * f],
        updateTriggers: { getColor: [f, glow] }, getWidth: 9 * f, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new PathLayer({ id: "lanes", data: lanesV, getPath: (d) => d.path, getColor: (d) => d.state === "narrow" ? [255, 92, 70, 255 * fa] : [255, 190, 90, 235 * fa],
        updateTriggers: { getColor: fa }, getWidth: (X && X.active() ? 5 : 2.6) * Math.max(0.45, f), widthUnits: "pixels", capRounded: true, pickable: true, getDashArray: (d) => d.state === "narrow" ? [0, 0] : [3, 2],
        extensions: [new PathStyleExtension({ dash: true })], parameters: { depthTest: false }, shadowEnabled: false }));
    }
    if (W) L.push(...W.layers(now));
    if (X && module === "fire") L.push(...X.layers());
    if (stations && module !== "ground" && module !== "flood") {
      L.push(new ScatterplotLayer({ id: "st-halo", data: stations, getPosition: (d) => d.c, getRadius: 22, radiusUnits: "pixels", getFillColor: (d) => (d.listed ? [244, 176, 65, 55] : [255, 106, 61, 55]), parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new ScatterplotLayer({ id: "st", data: stations, getPosition: (d) => d.c, getRadius: 7, radiusUnits: "pixels", getFillColor: (d) => (d.listed ? [244, 176, 65] : [255, 106, 61]), stroked: true,
        getLineColor: [255, 255, 255], lineWidthMinPixels: 2.5, parameters: { depthTest: false }, shadowEnabled: false }));
    }
    if (data.veh && street() && module !== "ground" && module !== "flood") {
      L.push(new ScatterplotLayer({ id: "hydrants", data: data.veh.water.points, getPosition: (d) => [d[0], d[1]], getRadius: 4, radiusUnits: "pixels",
        getFillColor: (d) => d[2] === 3 ? [70, 170, 255] : [40, 120, 230], stroked: true, getLineColor: [255, 255, 255], lineWidthMinPixels: 1.5, parameters: { depthTest: false }, shadowEnabled: false }));
    }
    const showDispatch = module === "fire";   // a dispatch belongs to Fire Reach; the Wards module keeps the view clear
    if (showDispatch && sel && sel.water) {
      L.push(new PathLayer({ id: "water-line", data: [sel.water], getPath: (d) => d.path, getColor: [70, 170, 255, 230], getWidth: 3, widthUnits: "pixels",
        getDashArray: [1.2, 1.2], extensions: [new PathStyleExtension({ dash: true })], capRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new ScatterplotLayer({ id: "water-pt", data: [sel.water], getPosition: (d) => d.path[1], getRadius: 7, radiusUnits: "pixels", getFillColor: [70, 170, 255],
        stroked: true, getLineColor: [255, 255, 255], lineWidthMinPixels: 2, parameters: { depthTest: false }, shadowEnabled: false }));
    }
    if (showDispatch && sel) {
      L.push(new SolidPolygonLayer({ id: "sel", data: [sel], getPolygon: (d) => d.ring, extruded: tilted, getElevation: (d) => d.h + 0.4,
        getFillColor: [255, 106, 61, 235], material: { ambient: .7, diffuse: .5 }, shadowEnabled: false }));
    }
    if (showDispatch && trip) {
      const done = trip.now >= trip.total;
      L.push(new PathLayer({ id: "route-glow", data: [trip], getPath: (d) => d.path, getColor: [255, 106, 61, done ? 90 : 40], getWidth: 16, widthUnits: "pixels", capRounded: true, jointRounded: true, updateTriggers: { getColor: done }, parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new PathLayer({ id: "route", data: [trip], getPath: (d) => d.path, getColor: [255, 106, 61, done ? 240 : 110], getWidth: done ? 5 : 4, widthUnits: "pixels", capRounded: true, jointRounded: true, updateTriggers: { getColor: done }, parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new TripsLayer({ id: "trip", data: [trip], getPath: (d) => d.path, getTimestamps: (d) => d.times, getColor: [255, 140, 70], widthMinPixels: 6,
        capRounded: true, jointRounded: true, trailLength: trip.total * .45, currentTime: trip.now, fadeTrail: true, parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new ScatterplotLayer({ id: "engine", data: [trip], getPosition: (d) => d.head, getRadius: 9, radiusUnits: "pixels", getFillColor: [255, 255, 255],
        stroked: true, getLineColor: [255, 106, 61], lineWidthMinPixels: 4, updateTriggers: { getPosition: trip.now }, parameters: { depthTest: false }, shadowEnabled: false }));
      if (trip.now >= trip.total) L.push(new PathLayer({ id: "hose", data: [trip], getPath: (d) => d.hosePath, getColor: [120, 200, 255], getWidth: 3, widthUnits: "pixels",
        getDashArray: [2, 1.5], extensions: [new PathStyleExtension({ dash: true })], parameters: { depthTest: false }, shadowEnabled: false }));
    }
    return L;
  }
  // deck.gl keeps the first lighting effect it is given and copies only the lights from later ones into it, so the
  // shadow colour is set on that first effect. Shadows fade in between zoom 14 and 15: further out, one shadow map would
  // be stretched over kilometres and turn blotchy, while a building's shadow is under a pixel anyway (switching shadows
  // off at run time breaks deck.gl, so they are made clear instead).
  let effectKey = "", liveLight = null;
  const shadowAlpha = () => Math.round(Math.max(0, Math.min(1, map.getZoom() - 14)) * 5) / 10;
  function draw(now = performance.now()) {
    const key = mode + Math.floor(when / 60000) + (wx ? wx.cloud + "" + wx.fog : "");
    let L = layers(now);
    if (overlayInside) { const first = labelsStart(); if (first) L = L.map((l) => (ONTOP.test(l.id) ? l : l.clone({ beforeId: first }))); }
    const props = { layers: L };
    if (key !== effectKey) { props.effects = [lighting()]; effectKey = key; if (!liveLight) liveLight = props.effects[0]; }
    liveLight.shadowColor = [28 / 255, 34 / 255, 60 / 255, shadowAlpha() * (mode === "night" ? 0.6 : 1) * (1 - 0.7 * cloud())];   // deck.gl takes 0-1 values here
    overlay.setProps(props);
  }
  // animate only while a fire engine is on the road; otherwise the scene is redrawn only when something changes
  // the Wards module's beacon and growing columns animate on their own, at most about 40 frames a second
  let wardLoop = false, wardLast = 0;
  function kickWards() { if (wardLoop) return; wardLoop = true; requestAnimationFrame(function tick(now) {
    if (!W || !W.animating()) { wardLoop = false; draw(); return; }
    if (now - wardLast > 24 && !(trip && trip.now < trip.total)) { wardLast = now; draw(now); }
    requestAnimationFrame(tick); }); }
  function animate(now) {
    if (!trip || trip.now >= trip.total) return;
    trip.now = Math.max(0, Math.min(trip.total, (now - trip.t0) / 1000 * trip.speed));
    trip.head = at(trip, trip.now);
    const eta = $("#eta"); if (eta) eta.textContent = num((trip.now / 60).toFixed(1));
    draw(now);
    if (trip.now < trip.total) requestAnimationFrame(animate); else finish();
  }

  /* ---------- routing ---------- */
  function loadGraph() {
    if (graph) return Promise.resolve(graph);
    if (!graphLoading) { toast(t("loading")); graphLoading = gunzip("data/graph.bin.gz").then((buf) => {
      const h = new Uint32Array(buf, 0, 4), N = h[0], E = h[1], S = h[2]; let o = 16;
      const xy = new Float32Array(buf, o, N * 2); o += N * 8;
      const start = new Uint32Array(buf, o, N + 1); o += (N + 1) * 4;
      const dst = new Uint32Array(buf, o, E); o += E * 4;
      const tt = new Float32Array(buf, o, E); o += E * 4;
      const st = new Uint32Array(buf, o, S); o += S * 4;
      const wd = new Uint8Array(buf, o, E); o += E; const ft = new Uint8Array(buf, o, E);   // clear width in decimetres; footway or not
      graph = { N, xy, start, dst, tt, st, wd, ft, ok: {}, isSt: new Int16Array(N).fill(-1) };
      st.forEach((v, i) => (graph.isSt[v] = i)); toast(null); return graph; }); }
    return graphLoading;
  }
  const usableEdge = (g, e, v) => g.wd[e] >= Math.round(v.need * 10) && (v.foot || !g.ft[e]);
  function usableNodes(g, key) {                      // nodes with at least one street this vehicle can use
    if (!g.ok[key]) { const v = VEH[key], m = new Uint8Array(g.N);
      for (let a = 0; a < g.N; a++) for (let e = g.start[a]; e < g.start[a + 1]; e++) if (usableEdge(g, e, v)) { m[a] = 1; break; }
      g.ok[key] = m; }
    return g.ok[key];
  }
  function nearestNode(g, lon, lat, mask) {
    const x = lon - O[0], y = lat - O[1], k = Math.cos(22.55 * Math.PI / 180); let best = -1, bd = Infinity;
    for (let i = 0; i < g.N; i++) { if (!mask[i]) continue; const dx = (g.xy[2 * i] - x) * k, dy = g.xy[2 * i + 1] - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  // Dijkstra outward from the building until the first fire station is reached; the path back is the engine's route
  // a node's position (offsets from O); nodes past N are the what-if simulator's new street points
  const nodeXY = (i) => (i < graph.N ? [graph.xy[2 * i], graph.xy[2 * i + 1]] : graph.vxy[i - graph.N]);
  function route(g, target, v) {
    const M = g.N + (g.vxy ? g.vxy.length : 0), need = Math.round(v.need * 10);
    const dist = new Float64Array(M).fill(Infinity), prev = new Int32Array(M).fill(-1);
    const heapN = new Int32Array(M * 2 + 16), heapD = new Float64Array(M * 2 + 16); let hs = 0;
    const push = (n, d) => { let i = hs++; while (i > 0) { const p = (i - 1) >> 1; if (heapD[p] <= d) break; heapN[i] = heapN[p]; heapD[i] = heapD[p]; i = p; } heapN[i] = n; heapD[i] = d; };
    const pop = () => { const n = heapN[0], d = heapD[0], ln = heapN[--hs], ld = heapD[hs]; let i = 0;
      while (true) { let c = 2 * i + 1; if (c >= hs) break; if (c + 1 < hs && heapD[c + 1] < heapD[c]) c++; if (heapD[c] >= ld) break; heapN[i] = heapN[c]; heapD[i] = heapD[c]; i = c; }
      heapN[i] = ln; heapD[i] = ld; return [n, d]; };
    dist[target] = 0; push(target, 0);
    while (hs) {
      const [a, d] = pop(); if (d > dist[a]) continue;
      if (a < g.N && g.isSt[a] >= 0) { const path = []; for (let v = a; v !== -1; v = prev[v]) path.push(v); return { path, secs: d, station: g.isSt[a] }; }
      if (a < g.N) for (let e = g.start[a]; e < g.start[a + 1]; e++) { if (!usableEdge(g, e, v)) continue; const b = g.dst[e], nd = d + g.tt[e]; if (nd < dist[b]) { dist[b] = nd; prev[b] = a; push(b, nd); } }
      const ex = g.extra && g.extra.get(a);
      if (ex) for (const [b, tt, wdx] of ex) { if (wdx < need) continue; const nd = d + tt; if (nd < dist[b]) { dist[b] = nd; prev[b] = a; push(b, nd); } }
    }
    return null;
  }
  function at(tr, s) {
    let i = 1; while (i < tr.times.length && tr.times[i] < s) i++;
    if (i >= tr.times.length) return tr.path[tr.path.length - 1];
    const f = (s - tr.times[i - 1]) / Math.max(1e-6, tr.times[i] - tr.times[i - 1]), a = tr.path[i - 1], b = tr.path[i];
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
  }
  const R = 6371000, rad = Math.PI / 180;
  const meters = (a, b) => Math.hypot((b[0] - a[0]) * rad * R * Math.cos(22.55 * rad), (b[1] - a[1]) * rad * R);

  function dispatch(c, i) {
    const s0 = c.starts[i], s1 = c.starts[i + 1], ring = [];
    for (let k = s0; k < s1; k++) ring.push([c.pos[2 * k] + O[0], c.pos[2 * k + 1] + O[1]]);
    const vk = vehicle, S = X && X.scen(c), v = S && S.imp[i] ? { ...c.V[vk], hend: S.hend } : c.V[vk];
    const he = [v.hend[2 * i] + O[0], v.hend[2 * i + 1] + O[1]];
    const nearestOnRing = (p) => { let best = ring[0], bd = Infinity; ring.forEach((q) => { const d = meters(q, p); if (d < bd) { bd = d; best = q; } }); return best; };
    const door = nearestOnRing(he), wp = [c.wpt[2 * i] + O[0], c.wpt[2 * i + 1] + O[1]];
    sel = { ring, h: c.H[i] > 0 ? c.H[i] : 9.6, c, i, water: { path: [nearestOnRing(wp), wp] } };
    trip = null; renderDispatch(c, i, null); draw();
    loadGraph().then((g) => {
      if (vk !== vehicle || !sel || sel.c !== c || sel.i !== i) return;        // the choice changed while the streets loaded
      const tgt = nearestNode(g, he[0], he[1], usableNodes(g, vk)), r = route(g, tgt, VEH[vk]);
      if (!r) { renderDispatch(c, i, false); return; }
      const path = r.path.map((v) => { const p = nodeXY(v); return [p[0] + O[0], p[1] + O[1]]; });
      const times = [0]; let len = 0;
      for (let k = 1; k < path.length; k++) { const d = meters(path[k - 1], path[k]); len += d; times.push(times[k - 1] + d); }
      const total = r.secs; times.forEach((v, k) => (times[k] = len ? v / len * total : 0));
      trip = { path, times, total, now: 0, t0: performance.now() + 900, speed: total / 8, head: path[0], len, station: r.station, hosePath: [he, door] };
      renderDispatch(c, i, trip); draw(); requestAnimationFrame(animate);
      const b = path.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [180, 90, -180, -90]);
      const wide = innerWidth > 860;
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: wide ? { left: 420, right: 80, top: 110, bottom: 110 } : { left: 30, right: 30, top: 90, bottom: innerHeight * .5 },
        pitch: tilted ? 58 : 0, bearing: map.getBearing(), duration: 1400, maxZoom: 16.8 });
    });
  }
  window.btDispatch = (k, i) => chunks[k] && dispatch(chunks[k], i);   // open a building's dispatch by chunk and index
  function finish() { toast(null); draw(); }
  function renderDispatch(c, i, tr) {
    const el = $("#dispatch"); el.classList.remove("idle");
    const S = X && X.scen(c), v = S && S.imp[i] ? { ...V(c), band: S.band, hose: S.hose } : V(c), band = v.band[i], chip = ["g", "a", "r"][band];
    const stName = tr && stations ? stations[tr.station].name : "…";
    el.innerHTML = `<h3>${t("dispatch")(num(c.ward[i]))}</h3>
      <div class="eta"><b id="eta">${tr === false ? "—" : num("0.0")}</b><span>${tr === false ? t("noRoute") : "/ " + (tr ? num((tr.total / 60).toFixed(1)) : "…") + " " + t("min")}</span></div>
      <div class="rows">
        <div><span>${t("veh")}</span><b>${t("v" + vehicle)}</b></div>
        <div><span>${t("from")}</span><b>${stName}</b></div>
        <div><span>${t("route")}</span><b>${tr ? num((tr.len / 1000).toFixed(2)) + " " + t("km") : "…"}</b></div>
        <div><span>${t("hose")}</span><b>${num(v.hose[i].toFixed(0))} ${t("m")}</b></div>
        <div><span>${t("water")}</span><b>${t("wk" + c.wk[i])} · ${num(Math.round(c.wm[i]))} ${t("m")}</b></div>
        <div><span>${t("height")}</span><b>${c.H[i] > 0 ? num(Math.round(c.H[i])) + " " + t("m") + " · " + t(c.hs[i] === 1 ? "hMapped" : "hSat") : t("hUnknown")}</b></div>
        <div><span>${t("outline")}</span><b>${t("srcs")[c.src[i]] || ""}</b></div>
      </div>
      <span class="chip ${chip}">${t("s" + band)}</span>`;
  }

  /* ---------- picking ---------- */
  map.on("click", (e) => {
    const info = overlay.pickObject({ x: e.point.x, y: e.point.y, radius: 3 });
    if (module === "wards") {                         // in the Wards module a tap opens the ward under it
      // a tapped place on the map (shop, hospital, school, stop...): its card, its ward and "send a fire engine here"
      const pl = POI_LAYERS.filter((id) => map.getLayer(id));
      const f = pl.length && map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: pl })[0];
      if (f) { const pr = f.properties, en = pr["name:latin"] || pr.name_en || pr.name || "", bn = pr["name:nonlatin"];
        const title = lang === "bn" && bn ? bn : en || bn || kindOf(pr);
        W.goPoint(f.geometry.coordinates.slice(0, 2), title, [kindOf(pr), lang === "bn" ? (en !== title ? en : "") : bn].filter(Boolean).join(" · "), false, true); return; }
      if (info && info.layer.id === "wcols") { W.open(info.object.w); return; }
      if (info && /^b\d+$/.test(info.layer.id)) { const w = chunks[+info.layer.id.slice(1)].ward[info.index]; if (w < 65535) W.open(w, { fly: false }); return; }
      const w = W.wardAt([e.lngLat.lng, e.lngLat.lat]); if (w != null) W.open(w, { fly: false });
      return;
    }
    if (module === "ground") {                        // Ground Motion: a tap shows the ground under the building
      if (info && /^b\d+$/.test(info.layer.id)) gmCard(chunks[+info.layer.id.slice(1)], info.index);
      return;
    }
    if (module === "flood") {                         // Flood: a tap shows the water at the building's door
      if (info && /^b\d+$/.test(info.layer.id)) flCard(chunks[+info.layer.id.slice(1)], info.index);
      return;
    }
    if (X && X.active()) {                            // what-if: a tap near a red or amber lane chooses it
      const ln = overlay.pickObject({ x: e.point.x, y: e.point.y, radius: 10, layerIds: ["lanes"] });
      if (ln && ln.object) { X.choose(ln.object); return; }
    }
    if (info && /^b\d+$/.test(info.layer.id)) { dispatch(chunks[+info.layer.id.slice(1)], info.index); return; }
    const w = map.getLayer("ward-hit") ? map.queryRenderedFeatures(e.point, { layers: ["ward-hit"] }) : [];
    if (w.length) showWard(w[0].properties.ward);
  });
  const POI_LAYERS = ["poi_r1", "poi_r7", "poi_r20", "poi_transit"];
  const KIND_BN = { hospital: "হাসপাতাল", clinic: "ক্লিনিক", doctors: "ডাক্তারখানা", pharmacy: "ওষুধের দোকান", school: "বিদ্যালয়", college: "কলেজ",
    university: "বিশ্ববিদ্যালয়", library: "গ্রন্থাগার", restaurant: "রেস্তোরাঁ", fast_food: "খাবারের দোকান", cafe: "ক্যাফে", bank: "ব্যাংক",
    bus: "বাস স্টপ", railway: "রেল স্টেশন", rail: "রেল স্টেশন", place_of_worship: "উপাসনালয়", police: "থানা", fire_station: "দমকল কেন্দ্র",
    post: "ডাকঘর", park: "পার্ক", garden: "বাগান", shop: "দোকান", grocery: "মুদির দোকান", clothing_store: "জামাকাপড়ের দোকান", hotel: "হোটেল",
    lodging: "থাকার জায়গা", fuel: "পেট্রল পাম্প", museum: "জাদুঘর", cinema: "সিনেমা হল", town_hall: "পৌর ভবন", marketplace: "বাজার", toilets: "শৌচালয়" };
  function kindOf(pr) { const k = pr.subclass && pr.subclass !== pr.class ? pr.subclass : pr.class || "";
    if (lang === "bn" && (KIND_BN[k] || KIND_BN[pr.class])) return KIND_BN[k] || KIND_BN[pr.class];
    const s = String(k).replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); }
  // the pointer becomes a hand over a place you can tap
  map.on("mousemove", (e) => { if (module !== "wards") return; const pl = POI_LAYERS.filter((id) => map.getLayer(id));
    map.getCanvas().style.cursor = pl.length && map.queryRenderedFeatures(e.point, { layers: pl }).length ? "pointer" : ""; });
  function showWard(w) {
    const v = data.veh && data.veh.vehicles[vehicle].wards[String(w)], wa = data.veh && data.veh.water.wards[String(w)], el = $("#ward");
    if (!v) { el.hidden = true; return; }
    el.hidden = false; el.dataset.w = w;
    el.innerHTML = `<h4>${t("ward")} ${num(w)} · ${t("v" + vehicle)}</h4><div class="rows">
      <div><span>${t("wb")}</span><b>${fmt(v[0])}</b></div><div><span>${t("wl")}</span><b>${fmt(v[1])}</b></div>
      <div><span>${t("wf")}</span><b>${fmt(v[2])}</b></div><div><span>${t("wd")}</span><b>${num(v[3])} ${t("min")}</b></div>
      <div><span>${t("wn")}</span><b>${fmt(wa[0])} ${t("m")}</b></div></div>
      <button class="wlink" id="wopen">${t("wmap")} →</button>`;
    $("#wopen").onclick = () => W.open(w);
  }


  /* ---------- free movement: forward, back, sideways, turn, tilt, up and down ---------- */
  const held = new Set();
  const KEYS = { w: "fwd", arrowup: "fwd", s: "back", arrowdown: "back", a: "left", arrowleft: "left", d: "right", arrowright: "right",
                 q: "turnL", e: "turnR", r: "tiltU", f: "tiltD", z: "down", x: "up", "+": "down", "=": "down", "-": "up", "_": "up" };
  let orbiting = false, last = 0, moving = false;
  function setOrbit(on) { orbiting = on; const b = document.querySelector('#nav [data-a="orbit"]'); b.setAttribute("aria-pressed", on); if (on) kick(); }
  function step(now) {
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    if (!held.size && !orbiting) { moving = false; last = 0; return; }
    const px = 520 * dt;                                          // screen pixels a second: the same feel at every zoom
    let dx = 0, dy = 0;
    if (held.has("fwd")) dy -= px; if (held.has("back")) dy += px;
    if (held.has("left")) dx -= px; if (held.has("right")) dx += px;
    const cam = { bearing: map.getBearing(), pitch: map.getPitch(), zoom: map.getZoom() };
    if (held.has("turnL")) cam.bearing -= 70 * dt; if (held.has("turnR")) cam.bearing += 70 * dt;
    if (orbiting) cam.bearing += 9 * dt;
    if (held.has("tiltU")) cam.pitch = Math.min(85, cam.pitch + 45 * dt); if (held.has("tiltD")) cam.pitch = Math.max(0, cam.pitch - 45 * dt);
    if (held.has("up")) cam.zoom -= 1.3 * dt; if (held.has("down")) cam.zoom += 1.3 * dt;
    if (dx || dy) map.panBy([dx, dy], { duration: 0 });
    map.jumpTo(cam);
    requestAnimationFrame(step);
  }
  function kick() { if (!moving) { moving = true; requestAnimationFrame(step); } }
  document.querySelectorAll("#nav button[data-a]").forEach((b) => {
    const a = b.dataset.a;
    if (a === "orbit") { b.onclick = () => setOrbit(!orbiting); return; }
    if (a === "north") { b.onclick = () => map.easeTo({ bearing: 0, duration: 700 }); return; }
    const start = (e) => { e.preventDefault(); held.add(a); b.classList.add("on"); try { b.setPointerCapture(e.pointerId); } catch {} kick(); };
    const stop = () => { held.delete(a); b.classList.remove("on"); };
    b.addEventListener("pointerdown", start); ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => b.addEventListener(ev, stop));
  });
  addEventListener("keydown", (e) => {
    if (e.target.closest && e.target.closest("input, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = KEYS[e.key.toLowerCase()]; if (!a) return;
    e.preventDefault(); held.add(a); const b = document.querySelector(`#nav [data-a="${a}"]`); if (b) b.classList.add("on"); kick();
  });
  addEventListener("keyup", (e) => { const a = KEYS[e.key.toLowerCase()]; if (!a) return; held.delete(a); const b = document.querySelector(`#nav [data-a="${a}"]`); if (b) b.classList.remove("on"); });
  addEventListener("blur", () => { held.clear(); document.querySelectorAll("#nav .on").forEach((b) => b.classList.remove("on")); });
  // any hand on the map stops the orbit
  ["mousedown", "touchstart", "wheel"].forEach((ev) => map.getCanvasContainer().addEventListener(ev, () => orbiting && setOrbit(false), { passive: true }));
  window.btMove = { held, kick, setOrbit };

  /* ---------- controls ---------- */
  function toast(msg) { const el = $("#toast"); el.hidden = !msg; if (msg) el.textContent = msg; }
  function syncControls() {
    document.body.dataset.mode = mode;
    document.querySelectorAll("#mode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === mode));
    document.querySelectorAll("#lens button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === lens));
    document.querySelectorAll("#veh button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === vehicle));
    const hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60 + 1e-6);
    const day = new Intl.DateTimeFormat(lang === "bn" ? "bn-IN" : "en-IN", { day: "numeric", month: lang === "bn" ? "long" : "short", timeZone: "Asia/Kolkata" }).format(when);
    $("#sunlabel").innerHTML = (mode === "night" ? "☾ " : "☀ ") + num(String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0")) + `<span class="sdate"> · ${day}</span>`;
    $("#sun").value = hour; skyMarks();
    const lv = $("#live"); lv.classList.toggle("on", live); lv.setAttribute("aria-pressed", live);
    lv.title = live ? t("liveOn") : t("liveOff");
  }
  function setMode(m) {
    if (m === mode) return; mode = m; syncControls(); renderWx();
    // a full style change (not a diff), so "style.load" always fires and the ward lines and water are added back;
    // the buildings, light and shadows do not wait for the basemap
    restyle();
  }
  function goLive() { live = true; locked = false; when = Date.now(); hour = istHour(when); setMode(autoMode(when)); syncControls(); styleSky(); draw(); }
  // every 20 s: the clock moves on; at sunset the city turns to night and at sunrise back to day
  setInterval(() => { if (!live) return; const m = Math.floor(Date.now() / 60000); if (m === Math.floor(when / 60000)) return;
    when = Date.now(); hour = istHour(when); setMode(autoMode(when)); syncControls(); draw(); }, 20000);
  // coming back to the tab after a while: catch up at once
  document.addEventListener("visibilitychange", () => { if (!document.hidden && live) { when = Date.now(); hour = istHour(when); setMode(autoMode(when)); syncControls(); draw(); loadWx(); } });
  $("#live").onclick = goLive;
  // the movement pad sits just above the dock, however many rows the dock takes; on phones the dock sits under the top bar
  new ResizeObserver(() => document.documentElement.style.setProperty("--dockh", document.querySelector(".dock").offsetHeight + "px")).observe(document.querySelector(".dock"));
  new ResizeObserver(() => document.documentElement.style.setProperty("--toph", document.querySelector(".topbar").offsetHeight + "px")).observe(document.querySelector(".topbar"));
  // the movement pad folds away to one round button (remembered on this device; folded at first on phones)
  { const nav = $("#nav"), saved = store.get("bt-nav"), fold = (f) => { nav.classList.toggle("folded", f); $("#navt").setAttribute("aria-expanded", !f); };
    fold(saved ? saved === "folded" : innerWidth <= 860);
    $("#navt").onclick = () => { const f = !nav.classList.contains("folded"); fold(f); store.set("bt-nav", f ? "folded" : "open"); }; }
  // the time slider is drawn as today's sky: sunrise and sunset placed where the real sun puts them
  var skyDay = -1;   // var: syncControls may run before this line
  function skyMarks() {
    const day0 = istMidnight(when); if (day0 === skyDay) return; skyDay = day0;
    let rise = 6, set = 18, prev = null;
    for (let m = 0; m <= 1440; m += 5) { const el = astro(day0 + m * 60000).sun.el;
      if (prev !== null && prev < -0.833 && el >= -0.833) rise = m / 60; if (prev !== null && prev >= -0.833 && el < -0.833) set = m / 60; prev = el; }
    const sl = $("#sun"); sl.style.setProperty("--sr", (rise / 23.75 * 100).toFixed(1) + "%"); sl.style.setProperty("--ss", (set / 23.75 * 100).toFixed(1) + "%");
  }
  // live weather and air quality for Kolkata from Open-Meteo (open data, no key; nothing about the viewer is sent)
  const AQI_COL = ["#3fb950", "#d4b106", "#f0883e", "#f85149", "#a371f7", "#8e1537"];
  async function loadWx() {
    try {
      const q = "latitude=22.57&longitude=88.36&timezone=Asia%2FKolkata";
      const [w, a] = await Promise.all([
        fetch("https://api.open-meteo.com/v1/forecast?" + q + "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m").then((r) => r.json()),
        fetch("https://air-quality-api.open-meteo.com/v1/air-quality?" + q + "&current=us_aqi,pm2_5").then((r) => r.json()).catch(() => null)]);
      const c = w.current; if (!c) throw 0;
      const aqi = a && a.current && a.current.us_aqi != null ? Math.round(a.current.us_aqi) : null;
      const prev = wx ? cloud() : -1;
      wx = { temp: Math.round(c.temperature_2m), feel: Math.round(c.apparent_temperature), hum: Math.round(c.relative_humidity_2m), code: c.weather_code,
        cloud: Math.round(c.cloud_cover), fog: c.weather_code === 45 || c.weather_code === 48, wind: Math.round(c.wind_speed_10m),
        aqi, aqiBand: aqi == null ? 0 : [50, 100, 150, 200, 300, Infinity].findIndex((x) => aqi <= x), pm: a && a.current ? Math.round(a.current.pm2_5) : null,
        at: (c.time || "").slice(11, 16) };
      renderWx(); if (cloud() !== prev) styleSky(); draw();
    } catch { if (!wx) $("#wx").hidden = true; }
  }
  function renderWx() {
    const el = $("#wx"); if (!wx) return; el.hidden = false;
    const ico = wx.fog ? "🌫" : wx.code >= 95 ? "⛈" : wx.code >= 51 ? "🌧" : wx.code >= 3 ? "☁" : wx.code >= 1 ? (mode === "night" ? "☁" : "⛅") : (mode === "night" ? "☾" : "☀");
    const txt = (t("wxc")[wx.code] || "");
    wx.aqiTxt = t("aqi")[wx.aqiBand];
    el.innerHTML = `<span aria-hidden="true">${ico}</span> ${num(wx.temp)}° <span class="wxt">${txt}</span>` +
      (wx.aqi != null ? ` <span class="aqi" style="--c:${AQI_COL[wx.aqiBand]}">AQI ${num(wx.aqi)}</span>` : "");
    el.title = t("wxTitle")(wx); el.setAttribute("aria-label", el.title);
  }
  loadWx(); setInterval(loadWx, 600000);
  fetch("data/snapshot.json", { cache: "no-cache" }).then((r) => r.json()).then((d) => { if (d && d.osm) { osmStamp = d.osm; render(); renderWx(); } }).catch(() => {});
  document.querySelectorAll("#mode button").forEach((b) => (b.onclick = () => {
    live = false; locked = true; setMode(b.dataset.v); syncControls(); }));
  document.querySelectorAll("#lens button").forEach((b) => (b.onclick = () => { lens = b.dataset.v; store.set("bt-lens", lens); syncControls(); draw(); }));
  document.querySelectorAll("#veh button").forEach((b) => (b.onclick = () => {
    if (vehicle === b.dataset.v) return; vehicle = b.dataset.v; store.set("bt-veh", vehicle); render(); draw();
    if (!$("#ward").hidden) showWard(+$("#ward").dataset.w);
    if (W) W.onVehicle();
    if (X) X.onVehicle();
    if (sel && chunks[sel.c.k]) dispatch(sel.c, sel.i); }));
  $("#sun").oninput = (e) => { live = false; hour = +e.target.value; when = istMidnight(when) + hour * 3600e3;
    if (!locked) setMode(autoMode(when)); syncControls(); draw(); };
  function setTilt(on, ease = true) { tilted = on; tiltBy[module] = on; $("#tilt").classList.toggle("on", on); $("#tilt").setAttribute("aria-pressed", on);
    if (ease) map.easeTo({ pitch: on ? 58 : 0, duration: 800 }); flatBase(); draw(); }
  $("#tilt").onclick = () => setTilt(!tilted);
  $("#tilt").classList.toggle("on", tilted); $("#tilt").setAttribute("aria-pressed", tilted);
  // skyline: drop to street height and look across the city to the horizon
  $("#skyline").onclick = () => {
    if (!tilted) setTilt(true, false);
    map.easeTo({ pitch: 84, zoom: Math.max(map.getZoom(), 16.6), duration: 1600 });
  };
  $("#lang").onclick = () => { lang = lang === "bn" ? "en" : "bn"; store.set("bt-lang", lang); render(); renderWx(); syncControls(); if (W) W.onLang(); if (X) X.onLang(); draw(); };
  $("#grip").onclick = () => $("#panel").classList.toggle("min");

  function render() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-t]").forEach((el) => { const v = t(el.dataset.t); if (typeof v === "string") el.textContent = v.replace("{osm}", osmDay()); });
    $("#lang").textContent = lang === "bn" ? "EN" : "বাংলা";
    document.querySelectorAll("#nav button[data-a]").forEach((b) => { const l = t("nav")[b.dataset.a] + (b.dataset.k ? ` (${b.dataset.k})` : ""); b.title = l; b.setAttribute("aria-label", l); });
    syncControls(); renderGround(); renderFlood();
    const v = VEH[vehicle];
    $("#l0").textContent = t("l0")(num(v.need.toFixed(1))); $("#l1").textContent = t("l1")(num(v.need.toFixed(1)), num(v.tight.toFixed(1)));
    $("#vnote").textContent = t("vnote")(num(v.w.toFixed(1)), num(v.need.toFixed(1)), v.foot);
    const s = data.veh ? data.veh.vehicles[vehicle] : data.summary; if (!s) return;
    $("#k1").textContent = fmt(s.buildings); $("#k2").textContent = fmt(s.roads_too_narrow); $("#k3").textContent = fmt(s.buildings_long_hose + s.buildings_beyond_long_hose);
    const tot = s.buildings_easy + s.buildings_long_hose + s.buildings_beyond_long_hose;
    $("#bands").innerHTML = [[s.buildings_easy, "var(--g)"], [s.buildings_long_hose, "var(--a)"], [s.buildings_beyond_long_hose, "var(--r)"]]
      .map(([v, c]) => `<i style="width:${Math.max(.6, v / tot * 100)}%;background:${c}"></i>`).join("");
    const V = data.verify;
    $("#verify").textContent = t("verify")({ n: fmt(V.rays_checked), a: fmt(V.agree_within_2mm ?? V.rays_checked), r: V.of_which_on_the_2mm_rule ? fmt(V.of_which_on_the_2mm_rule) : 0,
      mm: num((V.wall_position_error_max_mm_excluding_rule_cases ?? V.wall_position_error_max_mm).toFixed(1)) });
    if (sel && trip) renderDispatch(sel.c, sel.i, trip);
  }

  /* ---------- Ground Motion: the ground under each building, from Abanamon (tools/ground_motion.py) ---------- */
  function loadGround() {
    if (gmLoading) return gmLoading;
    gmLoading = Promise.all([gunzip("data/ground.bin.gz"), json("ground.json")]).then(([buf, info]) => {
      gm = new Int8Array(buf); gmInfo = info; renderGround(); draw();
    }).catch(() => { gmLoading = null; });
    return gmLoading;
  }
  // a chunk's values: the chunks are stored one after another in docs/data/buildings.json order
  function gmOf(c) {
    if (!gm) return null;
    if (!c.gm) { let o = 0; for (let k = 0; k < c.k; k++) o += data.index.chunks[k].n; c.gm = gm.subarray(o, o + c.n); }
    return c.gm;
  }
  // diverging: red sinks, blue rises, grey moves with the city; tenths of a mm/yr, clipped at 6 mm/yr
  const GM_DAY = [[168, 35, 31], [229, 72, 77], [239, 239, 239], [37, 125, 224], [26, 79, 156]];
  const GM_NIGHT = [[196, 52, 46], [229, 72, 77], [70, 72, 78], [51, 140, 237], [96, 160, 245]];
  function gmColor(v) {
    if (v === -128) return mode === "night" ? [30, 32, 38, 255] : [176, 180, 186, 255];
    const P = mode === "night" ? GM_NIGHT : GM_DAY, x = Math.max(-1, Math.min(1, v / 60)) * 2 + 2, i = Math.min(3, Math.floor(x)), f = x - i;
    return [0, 1, 2].map((j) => P[i][j] + (P[i + 1][j] - P[i][j]) * f).concat(255);
  }
  const gmSigned = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v).toFixed(1));
  function renderGround() {
    if (!gmInfo) return;
    $("#g1").textContent = fmt(gmInfo.with_reading); $("#g2").textContent = fmt(gmInfo.sinking); $("#g3").textContent = num(gmInfo.asc_dsc_r.toFixed(2));
    if (gmSel) gmCard(gmSel.c, gmSel.i);
  }
  function gmCard(c, i) {
    gmSel = { c, i };
    const el = $("#gcard"), g = gmOf(c), v = g ? g[i] : -128, w = c.ward[i], W_ = gmInfo && gmInfo.wards[String(w)];
    const wardRows = W_ ? `<div><span>${t("gWmed")} · ${t("ward")} ${num(w)}</span><b>${gmSigned(W_[0])} ${t("gUnit")}</b></div>
      <div><span>${t("gWshare")}</span><b>${num(Math.round(W_[1] * 100))}%</b></div>` : "";
    if (v === -128) { el.innerHTML = `<h4>${t("gHere")}</h4><p class="muted">${t("gNo")}</p><div class="rows">${wardRows}</div>`; return; }
    const r = v / 10, s = r < -3 ? 0 : r < -1 ? 1 : r <= 1 ? 2 : 3, col = gmColor(v);
    el.innerHTML = `<h4>${t("gHere")}</h4>
      <p class="gval"><i style="background:rgb(${col[0]},${col[1]},${col[2]})"></i><b>${gmSigned(r)}</b> <span>${t("gUnit")}</span></p>
      <p class="gstate">${t("gS")[s]}</p><div class="rows">${wardRows}</div>`;
  }

  /* ---------- Flood: the water at each building in September 2025, from Surakkha (tools/flood.py) ---------- */
  function loadFlood() {
    if (flLoading) return flLoading;
    flLoading = Promise.all([gunzip("data/flood.bin.gz"), json("flood.json")]).then(([buf, info]) => {
      const a = new Uint8Array(buf), n = a.length >> 1; fl = { d: a.subarray(0, n), h: a.subarray(n) }; flInfo = info; renderFlood(); draw();
    }).catch(() => { flLoading = null; });
    return flLoading;
  }
  function flOf(c) {
    if (!fl) return null;
    if (!c.fl) { let o = 0; for (let k = 0; k < c.k; k++) o += data.index.chunks[k].n; c.fl = { d: fl.d.subarray(o, o + c.n), h: fl.h.subarray(o, o + c.n) }; }
    return c.fl;
  }
  // sequential blues: dry buildings stay pale; 2 cm steps, full colour at 1 m
  const FL_DAY = [[236, 233, 226], [198, 219, 239], [107, 174, 214], [33, 113, 181], [8, 48, 107]];
  const FL_NIGHT = [[58, 60, 66], [52, 92, 140], [60, 130, 200], [90, 170, 240], [170, 215, 255]];
  function flColor(v) {
    if (v === 255) return mode === "night" ? [30, 32, 38, 255] : [176, 180, 186, 255];
    const cm = v * 2, P = mode === "night" ? FL_NIGHT : FL_DAY;
    const x = cm < 10 ? 0 : Math.min(4, 1 + (cm - 10) / 30), i = Math.min(3, Math.floor(x)), f = x - i;
    return [0, 1, 2].map((j) => P[i][j] + (P[i + 1][j] - P[i][j]) * f).concat(255);
  }
  function renderFlood() {
    if (!flInfo) return;
    $("#f1").textContent = fmt(flInfo.over_30cm); $("#f2").textContent = fmt(flInfo.over_50cm); $("#f3").textContent = fmt(flInfo.wet_over_6h);
    if (flSel) flCard(flSel.c, flSel.i);
  }
  function flCard(c, i) {
    flSel = { c, i };
    const el = $("#fcard"), g = flOf(c), v = g ? g.d[i] : 255, w = c.ward[i], W_ = flInfo && flInfo.wards[String(w)];
    const wardRows = W_ ? `<div><span>${t("fWshare")} · ${t("ward")} ${num(w)}</span><b>${num(Math.round(W_[0] * 100))}%</b></div>
      <div><span>${t("fWmed")}</span><b>${num(W_[1])} cm</b></div>` : "";
    if (v === 255) { el.innerHTML = `<h4>${t("fHere")}</h4><p class="muted">${t("fNo")}</p><div class="rows">${wardRows}</div>`; return; }
    const cm = v * 2, hrs = g.h[i] / 5, s = cm < 10 ? 0 : cm < 30 ? 1 : cm < 60 ? 2 : 3, col = flColor(v);
    el.innerHTML = `<h4>${t("fHere")}</h4>
      <p class="gval"><i style="background:rgb(${col[0]},${col[1]},${col[2]})"></i><b>${num(cm)}</b> <span>${t("fUnit")}</span></p>
      <p class="gstate">${t("fS")[s]}</p>
      <div class="rows"><div><span>${t("fHours")}</span><b>${num(hrs.toFixed(1))} ${t("fh")}</b></div>${wardRows}</div>`;
  }

  /* ---------- modules: Fire Reach, Wards, Ground Motion and Flood ---------- */
  function setModule(m) {
    if (m === module && W) { W.activate(m === "wards"); return; }
    module = m; store.set("bt-mod", m);
    $("#mod-fire").hidden = m !== "fire"; $("#mod-wards").hidden = m !== "wards"; $("#mod-ground").hidden = m !== "ground"; $("#mod-flood").hidden = m !== "flood";
    if (m === "ground") loadGround();
    if (m === "flood") loadFlood();
    document.querySelectorAll(".modules .mod[data-m]").forEach((b) => { const on = b.dataset.m === m; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    if (W) W.activate(m === "wards");
    if (innerWidth <= 860) $("#panel").classList.remove("min");
    if (tiltBy[m] !== tilted) setTilt(tiltBy[m]);
    swapOverlay();
    restyle();
  }
  W = window.MHWards({
    map, mapReady, $, store, O, lang: () => lang, mode: () => mode, vehicle: () => vehicle, vlabel: (v) => t("v" + v), draw: () => draw(), kick: () => kickWards(),
    setVehicle: (v) => { const b = document.querySelector(`#veh button[data-v="${v}"]`); if (b) b.click(); },
    setModule, setLens: (l) => { lens = l; store.set("bt-lens", l); syncControls(); draw(); }, toast, chunks: () => chunks,
    dispatch: (c, i) => dispatch(c, i), orbit: () => window.btMove.setOrbit(true),
  });
  X = window.MHWhatIf({
    map, $, O, lang: () => lang, vehicle: () => vehicle, VEH, vlabel: (v) => t("v" + v), chunks: () => chunks, graph: () => loadGraph(), nodeXY: (i) => nodeXY(i),
    summary: (vk) => data.veh.vehicles[vk], toast, redraw: () => { scenStamp++; draw(); if (sel && chunks[sel.c.k] && trip) renderDispatch(sel.c, sel.i, trip); },
  });
  window.btWhatIf = { X, lanes: () => lanes, chunks: () => chunks };   // handles for scripted checks, like btMap
  document.querySelectorAll(".modules .mod[data-m]").forEach((b) => (b.onclick = () => setModule(b.dataset.m)));
  $("#mod-fire").hidden = module !== "fire"; $("#mod-wards").hidden = module !== "wards"; $("#mod-ground").hidden = module !== "ground"; $("#mod-flood").hidden = module !== "flood";
  if (module === "ground") loadGround();
  if (module === "flood") loadFlood();
  document.querySelectorAll(".modules .mod[data-m]").forEach((b) => b.classList.toggle("on", b.dataset.m === module));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && module === "wards" && !(e.target.closest && e.target.closest("input"))) W.clear(); });

  /* ---------- start ---------- */
  Promise.all(["buildings.json", "fire_summary.json", "verify.json", "vehicles.json", "fire_stations.geojson", "wards.geojson"].map(json))
    .then(([idx, s, v, vh, st, wg]) => {
      Object.assign(data, { index: idx, summary: s, verify: v, veh: vh });
      stations = st.features.map((f) => ({ c: f.geometry.coordinates, name: f.properties.name, listed: f.properties.src === "listed" }));
      stations.forEach((s) => { const el = document.createElement("div"); el.className = "stlabel"; el.textContent = s.name;
        new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -16] }).setLngLat(s.c).addTo(map); });
      wardsGeo = wg; if (map.isStyleLoaded()) { styleBase(); applyTheme(); } W.setGeo(wg);
      json("boroughs.geojson").then((b) => { boroughsGeo = b; if (map.isStyleLoaded()) applyTheme(); }).catch(() => {});
      render(); loadVisible();
      gunzip("data/trees.bin.gz").then((buf) => {
        const n = new Uint32Array(buf, 0, 1)[0], pos = new Float32Array(buf, 4, n * 2), h = new Uint8Array(buf, 4 + n * 8, n), kind = new Uint8Array(buf, 4 + n * 9, n);
        trees = { n, pos, h, kind, data: Array.from({ length: n }, (_, i) => i) }; draw(); });
      gunzip("data/glints.geojson.gz").then((buf) => { glints = JSON.parse(new TextDecoder().decode(buf)); addWater(); });
      gunzip("data/lanes.geojson.gz").then((buf) => { lanes = JSON.parse(new TextDecoder().decode(buf)).features.map((f) => ({ path: f.geometry.coordinates, ...f.properties })); draw(); });
      const fly = () => map.flyTo({ center: [88.3548, 22.5822], zoom: 16.3, pitch: 60, bearing: -28, duration: 5200, essential: true });
      if (!linked) { if (map.loaded()) setTimeout(fly, 400); else map.once("load", () => setTimeout(fly, 400)); }
      const wh = location.hash.match(/ward=(\d+)/);   // a link to one ward: open it in the Wards module
      if (wh) W.open(+wh[1], { fly: !linkedView });
      else if (/(^#|&)wards\b/.test(location.hash)) setModule("wards");   // #wards opens the Wards module (old Ward Map links land here)
      else if (module === "wards") W.activate(true);
    });
  render();
})();
