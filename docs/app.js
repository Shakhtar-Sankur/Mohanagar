/* Mohanagar viewer: deck.gl (WebGL2) city with real sun shadows, over MapLibre; live fire-engine dispatch. */
(() => {
  const { MapboxOverlay, SolidPolygonLayer, PathLayer, ScatterplotLayer, TripsLayer, TextLayer, LightingEffect, AmbientLight,
          DirectionalLight, COORDINATE_SYSTEM, PathStyleExtension } = deck;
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
    en: { brand: "Mohanagar", sub: "Open digital twin · Kolkata", m1: "Fire Reach", m2: "Puja crowds", m3: "Flood & surge", m4: "Ground movement", soon: "soon",
      eyebrow: "Module 1 · Fire Reach", title: "Can a fire engine reach every building?",
      idle: "Tap any building. The nearest fire engine is dispatched along the real streets, avoiding lanes too narrow for it.",
      kb: "buildings in 3D", kn: "lanes too narrow", kh: "need a long hose",
      b0: "Within 30 m of a lane an engine can drive", b1: "30–90 m: long hose run", b2: "Beyond 90 m", l0: "Lane under 3 m clear: no engine", l1: "Tight lane, 3–3.5 m",
      method: "Method, checks and limits", day: "Day", night: "Night", real: "Realistic", risk: "Risk",
      lim1: "Only 7 fire stations are on the open map; the city has more, so drive times are upper limits.",
      lim2: "Buildings missing from the open map make lanes look wider. Parked vehicles, stalls, balconies and wires are not measured. Heights are mapped for few buildings; the rest are drawn as 3 floors.",
      lim3: "For planning and preparation only. Not a safety certificate for any building or lane.",
      data: "© OpenStreetMap contributors (ODbL), 2 Dec 2026 · Wards: DataMeet (CC BY-SA) · Basemap: OpenFreeMap",
      verify: (v) => `Every lane is measured by 4.5 million GPU rays between the mapped walls. ${v.n} rays picked at random were measured again with exact double-precision maths: all ${v.n} agree, the largest wall-position difference ${v.mm} mm.`,
      dispatch: (w) => `Dispatch · Ward ${w}`, min: "min", from: "From", route: "Route", hose: "Hose to the door", height: "Height", m: "m", km: "km",
      hUnknown: "not mapped (3 floors shown)", s0: "Engine reaches within 30 m", s1: "Long hose run needed", s2: "Beyond 90 m of hose", noRoute: "No drivable route found",
      loading: "Loading the street network…", skyline: "Skyline", keys: "W A S D move · Q E turn · R F tilt · Z X up/down",
      nav: { fwd: "Forward", back: "Back", left: "Left", right: "Right", turnL: "Turn left", turnR: "Turn right", tiltU: "Look up", tiltD: "Look down", up: "Rise", down: "Drop", orbit: "Orbit around", north: "Face north" }, ward: "Ward", wb: "buildings", wl: "need 30–90 m of hose", wf: "beyond 90 m", wd: "typical drive", lane: "Lane", clear: "clear" },
    bn: { brand: "মহানগর", sub: "উন্মুক্ত ডিজিটাল টুইন · কলকাতা", m1: "দমকলের নাগাল", m2: "পুজোর ভিড়", m3: "বন্যা ও জলোচ্ছ্বাস", m4: "মাটির নড়াচড়া", soon: "শীঘ্রই",
      eyebrow: "মডিউল ১ · দমকলের নাগাল", title: "দমকলের গাড়ি কি প্রতিটি বাড়িতে পৌঁছোতে পারে?",
      idle: "যে কোনও বাড়িতে ট্যাপ করুন। নিকটতম দমকলের গাড়ি আসল রাস্তা ধরে রওনা দেবে, খুব সরু গলি এড়িয়ে।",
      kb: "বাড়ি ৩ডি-তে", kn: "খুব সরু গলি", kh: "লম্বা হোস লাগবে",
      b0: "দমকলের গাড়ি চলার রাস্তা থেকে ৩০ মিটারের মধ্যে", b1: "৩০–৯০ মিটার: লম্বা হোস", b2: "৯০ মিটারের বেশি", l0: "৩ মিটারের কম ফাঁকা গলি: গাড়ি ঢুকবে না", l1: "আঁটসাঁট গলি, ৩–৩.৫ মিটার",
      method: "পদ্ধতি, যাচাই ও সীমাবদ্ধতা", day: "দিন", night: "রাত", real: "বাস্তব", risk: "ঝুঁকি",
      lim1: "উন্মুক্ত মানচিত্রে মাত্র ৭টি দমকল কেন্দ্র আছে; শহরে আরও আছে, তাই পৌঁছোনোর সময় সর্বোচ্চ সীমা।",
      lim2: "মানচিত্রে না থাকা বাড়ির জন্য গলি চওড়া দেখাতে পারে। দাঁড়িয়ে থাকা গাড়ি, দোকান, বারান্দা ও তার মাপা হয়নি। অল্প বাড়ির উচ্চতা মানচিত্রে আছে; বাকিগুলি ৩ তলা ধরে আঁকা।",
      lim3: "শুধু পরিকল্পনা ও প্রস্তুতির জন্য। কোনও বাড়ি বা গলির নিরাপত্তা শংসাপত্র নয়।",
      data: "© OpenStreetMap অবদানকারীরা (ODbL), ২ ডিসেম্বর ২০২৬ · ওয়ার্ড: DataMeet (CC BY-SA) · মানচিত্র: OpenFreeMap",
      verify: (v) => `মানচিত্রের দেওয়ালের মাঝে ৪৫ লক্ষ জিপিইউ রশ্মি দিয়ে প্রতিটি গলি মাপা হয়েছে। এলোমেলোভাবে বাছা ${v.n}টি রশ্মি আবার নিখুঁত ডাবল-প্রিসিশন গণিতে মাপা হয়েছে: ${v.n}টিই মিলেছে, দেওয়ালের অবস্থানে সবচেয়ে বড় পার্থক্য ${v.mm} মিলিমিটার।`,
      dispatch: (w) => `রওনা · ওয়ার্ড ${w}`, min: "মিনিট", from: "যেখান থেকে", route: "পথ", hose: "দরজা পর্যন্ত হোস", height: "উচ্চতা", m: "মিটার", km: "কিমি",
      hUnknown: "মানচিত্রে নেই (৩ তলা দেখানো)", s0: "৩০ মিটারের মধ্যে গাড়ি পৌঁছোয়", s1: "লম্বা হোস লাগবে", s2: "৯০ মিটারের বেশি হোস", noRoute: "গাড়ি চলার পথ পাওয়া যায়নি",
      loading: "রাস্তার জাল লোড হচ্ছে…", skyline: "আকাশরেখা", keys: "W A S D চলা · Q E ঘোরা · R F কাত · Z X ওঠা/নামা",
      nav: { fwd: "সামনে", back: "পিছনে", left: "বাঁয়ে", right: "ডাইনে", turnL: "বাঁদিকে ঘোরা", turnR: "ডানদিকে ঘোরা", tiltU: "উপরে তাকানো", tiltD: "নিচে তাকানো", up: "উপরে ওঠা", down: "নিচে নামা", orbit: "চারপাশে ঘোরা", north: "উত্তর দিকে মুখ" }, ward: "ওয়ার্ড", wb: "বাড়ি", wl: "৩০–৯০ মিটার হোস লাগবে", wf: "৯০ মিটারের বেশি", wd: "সাধারণ সময়", lane: "গলি", clear: "ফাঁকা" },
  };
  const t = (k) => T[lang][k];

  /* ---------- state ---------- */
  let mode = store.get("bt-mode") || "day", lens = store.get("bt-lens") || "real", tilted = true, hour = 14.5;
  const chunks = [];            // loaded building chunks
  let lanes = null, stations = null, wardsGeo = null, graph = null, graphLoading = null;
  let trip = null, sel = null;  // current dispatch, selected building
  const data = {};

  const gunzip = (url) => fetch(url).then((r) => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const json = (f) => fetch("data/" + f).then((r) => r.json());

  /* ---------- map + deck ---------- */
  const linked = /view=/.test(location.hash);   // checked before the map writes its own view into the address
  const map = new maplibregl.Map({ container: "map", style: STYLE[mode], center: [88.355, 22.565], zoom: 12.2, pitch: 35, bearing: -12,
    maxPitch: 85, maxBounds: [[87.9, 22.2], [88.8, 22.9]], attributionControl: { compact: true }, hash: "view" });
  window.btMap = map;
  map.keyboard.disable();   // the movement controls below handle the keyboard
  const overlay = new MapboxOverlay({ interleaved: false, layers: [], pickingRadius: 4,
    getTooltip: ({ layer, object }) => layer && layer.id === "lanes" && object ? `${object.name || t("lane")} · ${num(object.w)} ${t("m")} ${t("clear")}` : null });
  map.addControl(overlay);
  window.btDeck = overlay;

  // where the sun is over Kolkata (22.57 N, 88.36 E) on 2 December at a given hour, India Standard Time
  function sunDir(h) {
    const rad = Math.PI / 180, lat = 22.57 * rad, dec = -22.1 * rad;             // solar declination on 2 December
    const solar = h + (88.36 - 82.5) * 4 / 60 + 10.9 / 60;                       // longitude correction + equation of time
    const H = (solar - 12) * 15 * rad;
    const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H));
    // light travels from the sun towards the ground: x east, y north, z up
    return { dir: [-Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), -Math.max(Math.sin(el), 0.05)], el: el / rad };
  }
  window.btSun = sunDir;
  function lighting() {
    if (mode === "night")
      return new LightingEffect({ amb: new AmbientLight({ color: [150, 165, 210], intensity: 1.25 }),
        moon: new DirectionalLight({ direction: [0.6, 0.9, -0.8], color: [170, 190, 235], intensity: 0.75 }) });
    const s = sunDir(hour), low = Math.max(0, Math.min(1, s.el / 25));             // warmer, softer light near sunrise and sunset
    const sun = new DirectionalLight({ direction: s.dir, color: [255, 228 + 18 * low, 196 + 34 * low], intensity: 0.9 + 0.8 * low, _shadow: true });
    const eff = new LightingEffect({ amb: new AmbientLight({ color: [255, 250, 242], intensity: 0.95 }), sun });
    eff.shadowColor = [28 / 255, 34 / 255, 60 / 255, 0.5];   // deck.gl takes 0-1 values here
    return eff;
  }

  function styleBase() {
    for (const l of map.getStyle().layers) {
      const sl = l["source-layer"] || "";
      if (sl === "building" || /building/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
      if (sl === "boundary") map.setLayoutProperty(l.id, "visibility", "none");
    }
    if (mode === "day") try { map.setSky({ "sky-color": "#9cc4e4", "horizon-color": "#f3ead8", "fog-color": "#e9e2d2", "sky-horizon-blend": .6, "horizon-fog-blend": .7, "fog-ground-blend": .55, "atmosphere-blend": 0 }); } catch {}
    else try { map.setSky({ "sky-color": "#05070c", "horizon-color": "#1d2a44", "fog-color": "#0d1117", "sky-horizon-blend": .5, "horizon-fog-blend": .6, "fog-ground-blend": .5, "atmosphere-blend": 0 }); } catch {}
    if (wardsGeo && !map.getSource("wards")) {
      map.addSource("wards", { type: "geojson", data: wardsGeo, promoteId: "ward" });
      map.addLayer({ id: "ward-hit", type: "fill", source: "wards", paint: { "fill-color": "#000", "fill-opacity": 0 } });
      map.addLayer({ id: "ward-line", type: "line", source: "wards", paint: { "line-color": mode === "day" ? "#5a4a3a" : "#8fa3c4", "line-opacity": .35, "line-width": 1 } });
    }
  }
  map.on("style.load", () => { styleBase(); draw(); });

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
    const st = new Uint8Array(buf, o, n);
    const tone = new Uint8Array(n); for (let i = 0; i < n; i++) tone[i] = ((i * 2654435761) >>> 0) % PLASTER.length;
    return { n, pos, starts, H, hose, drive, hend, ward, band, st, tone, data: { length: n, startIndices: starts, attributes: { getPolygon: { value: pos, size: 2 } } } };
  }
  const street = () => map.getZoom() >= 13.5;   // buildings are drawn from street level up
  function loadVisible() {
    if (!data.index || !street()) return;
    const b = map.getBounds(), pad = 0.01;
    data.index.chunks.forEach((c, k) => {
      if (chunks[k] !== undefined) return;
      const [w, s, e, n] = c.bbox;
      if (e < b.getWest() - pad || w > b.getEast() + pad || n < b.getSouth() - pad || s > b.getNorth() + pad) return;
      chunks[k] = null;
      gunzip("data/" + c.file + ".gz").then((buf) => { chunks[k] = Object.assign(parseChunk(buf), { k }); draw(); });
    });
  }
  let wasStreet = false;
  map.on("moveend", () => { loadVisible(); if (street() !== wasStreet) { wasStreet = street(); draw(); } });

  /* ---------- layers ---------- */
  const ELEV = (c) => (_, { index }) => (c.H[index] > 0 ? c.H[index] : 9.6);
  function buildingColor(c) {
    if (lens === "risk") return (_, { index }) => [...BAND[c.band[index]], 255];
    if (mode === "night") return (_, { index }) => { const p = PLASTER[c.tone[index]]; return [p[0] * .26 + 14, p[1] * .26 + 16, p[2] * .26 + 24, 255]; };
    return (_, { index }) => [...PLASTER[c.tone[index]], 255];
  }
  function layers(now) {
    const L = [];
    // a ground plane that receives the buildings' shadows
    if (mode === "day") L.push(new SolidPolygonLayer({ id: "ground", data: [{ p: [[88.18, 22.38], [88.52, 22.38], [88.52, 22.68], [88.18, 22.68]] }],
      getPolygon: (d) => d.p, getFillColor: [0, 0, 0, 0] }));
    for (const c of chunks) {
      if (!c) continue;
      L.push(new SolidPolygonLayer({ id: "b" + c.k, data: c.data, _normalize: false, _windingOrder: "CCW", extruded: tilted, wireframe: false,
        coordinateSystem: COORDINATE_SYSTEM.LNGLAT_OFFSETS, coordinateOrigin: [O[0], O[1], 0],
        getElevation: ELEV(c), getFillColor: buildingColor(c), pickable: true, autoHighlight: true,
        highlightColor: [255, 106, 61, 200], material: { ambient: .55, diffuse: .6, shininess: 18, specularColor: [36, 36, 36] }, visible: street(),
        updateTriggers: { getFillColor: [lens, mode] } }));
    }
    if (lanes) {
      const glow = lens === "risk" || mode === "night";
      L.push(new PathLayer({ id: "lanes-glow", data: lanes, getPath: (d) => d.path, getColor: (d) => d.state === "narrow" ? [255, 77, 61, glow ? 90 : 45] : [255, 181, 71, glow ? 70 : 30],
        getWidth: 9, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new PathLayer({ id: "lanes", data: lanes, getPath: (d) => d.path, getColor: (d) => d.state === "narrow" ? [255, 92, 70, 255] : [255, 190, 90, 235],
        getWidth: 2.6, widthUnits: "pixels", capRounded: true, pickable: true, getDashArray: (d) => d.state === "narrow" ? [0, 0] : [3, 2],
        extensions: [new PathStyleExtension({ dash: true })], parameters: { depthTest: false }, shadowEnabled: false }));
    }
    if (stations) {
      L.push(new ScatterplotLayer({ id: "st-halo", data: stations, getPosition: (d) => d.c, getRadius: 22, radiusUnits: "pixels", getFillColor: [255, 106, 61, 55], parameters: { depthTest: false }, shadowEnabled: false }));
      L.push(new ScatterplotLayer({ id: "st", data: stations, getPosition: (d) => d.c, getRadius: 7, radiusUnits: "pixels", getFillColor: [255, 106, 61], stroked: true,
        getLineColor: [255, 255, 255], lineWidthMinPixels: 2.5, parameters: { depthTest: false }, shadowEnabled: false }));
    }
    if (sel) {
      L.push(new SolidPolygonLayer({ id: "sel", data: [sel], getPolygon: (d) => d.ring, extruded: tilted, getElevation: (d) => d.h + 0.4,
        getFillColor: [255, 106, 61, 235], material: { ambient: .7, diffuse: .5 }, shadowEnabled: false }));
    }
    if (trip) {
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
  let effectKey = "";
  function draw(now = performance.now()) {
    const key = mode + hour;
    const props = { layers: layers(now) };
    if (key !== effectKey) { props.effects = [lighting()]; effectKey = key; }
    overlay.setProps(props);
  }
  // animate only while a fire engine is on the road; otherwise the scene is redrawn only when something changes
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
      const st = new Uint32Array(buf, o, S);
      graph = { N, xy, start, dst, tt, st, isSt: new Int16Array(N).fill(-1) };
      st.forEach((v, i) => (graph.isSt[v] = i)); toast(null); return graph; }); }
    return graphLoading;
  }
  function nearestNode(g, lon, lat) {
    const x = lon - O[0], y = lat - O[1], k = Math.cos(22.55 * Math.PI / 180); let best = -1, bd = Infinity;
    for (let i = 0; i < g.N; i++) { const dx = (g.xy[2 * i] - x) * k, dy = g.xy[2 * i + 1] - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  // Dijkstra outward from the building until the first fire station is reached; the path back is the engine's route
  function route(g, target) {
    const dist = new Float64Array(g.N).fill(Infinity), prev = new Int32Array(g.N).fill(-1);
    const heapN = new Int32Array(g.N * 2 + 16), heapD = new Float64Array(g.N * 2 + 16); let hs = 0;
    const push = (n, d) => { let i = hs++; while (i > 0) { const p = (i - 1) >> 1; if (heapD[p] <= d) break; heapN[i] = heapN[p]; heapD[i] = heapD[p]; i = p; } heapN[i] = n; heapD[i] = d; };
    const pop = () => { const n = heapN[0], d = heapD[0], ln = heapN[--hs], ld = heapD[hs]; let i = 0;
      while (true) { let c = 2 * i + 1; if (c >= hs) break; if (c + 1 < hs && heapD[c + 1] < heapD[c]) c++; if (heapD[c] >= ld) break; heapN[i] = heapN[c]; heapD[i] = heapD[c]; i = c; }
      heapN[i] = ln; heapD[i] = ld; return [n, d]; };
    dist[target] = 0; push(target, 0);
    while (hs) {
      const [a, d] = pop(); if (d > dist[a]) continue;
      if (g.isSt[a] >= 0) { const path = []; for (let v = a; v !== -1; v = prev[v]) path.push(v); return { path, secs: d, station: g.isSt[a] }; }
      for (let e = g.start[a]; e < g.start[a + 1]; e++) { const b = g.dst[e], nd = d + g.tt[e]; if (nd < dist[b]) { dist[b] = nd; prev[b] = a; push(b, nd); } }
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
    const he = [c.hend[2 * i] + O[0], c.hend[2 * i + 1] + O[1]];
    sel = { ring, h: c.H[i] > 0 ? c.H[i] : 9.6, c, i };
    let door = ring[0], bd = Infinity; ring.forEach((p) => { const d = meters(p, he); if (d < bd) { bd = d; door = p; } });
    trip = null; renderDispatch(c, i, null);
    loadGraph().then((g) => {
      const tgt = nearestNode(g, he[0], he[1]), r = route(g, tgt);
      if (!r) { renderDispatch(c, i, false); return; }
      const path = r.path.map((v) => [g.xy[2 * v] + O[0], g.xy[2 * v + 1] + O[1]]);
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
  function finish() { toast(null); draw(); }
  function renderDispatch(c, i, tr) {
    const el = $("#dispatch"); el.classList.remove("idle");
    const band = c.band[i], chip = ["g", "a", "r"][band];
    const stName = tr && stations ? stations[tr.station].name : "…";
    el.innerHTML = `<h3>${t("dispatch")(num(c.ward[i]))}</h3>
      <div class="eta"><b id="eta">${tr === false ? "—" : num("0.0")}</b><span>${tr === false ? t("noRoute") : "/ " + (tr ? num((tr.total / 60).toFixed(1)) : "…") + " " + t("min")}</span></div>
      <div class="rows">
        <div><span>${t("from")}</span><b>${stName}</b></div>
        <div><span>${t("route")}</span><b>${tr ? num((tr.len / 1000).toFixed(2)) + " " + t("km") : "…"}</b></div>
        <div><span>${t("hose")}</span><b>${num(c.hose[i].toFixed(0))} ${t("m")}</b></div>
        <div><span>${t("height")}</span><b>${c.H[i] > 0 ? num(Math.round(c.H[i])) + " " + t("m") : t("hUnknown")}</b></div>
      </div>
      <span class="chip ${chip}">${t("s" + band)}</span>`;
  }

  /* ---------- picking ---------- */
  map.on("click", (e) => {
    const info = overlay.pickObject({ x: e.point.x, y: e.point.y, radius: 3 });
    if (info && /^b\d+$/.test(info.layer.id)) { dispatch(chunks[+info.layer.id.slice(1)], info.index); return; }
    const w = map.getLayer("ward-hit") ? map.queryRenderedFeatures(e.point, { layers: ["ward-hit"] }) : [];
    if (w.length) showWard(w[0].properties.ward);
  });
  function showWard(w) {
    const v = data.wards && data.wards[String(w)], el = $("#ward"); if (!v) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<h4>${t("ward")} ${num(w)}</h4><div class="rows">
      <div><span>${t("wb")}</span><b>${fmt(v.buildings)}</b></div><div><span>${t("wl")}</span><b>${fmt(v.long_hose)}</b></div>
      <div><span>${t("wf")}</span><b>${fmt(v.beyond)}</b></div><div><span>${t("wd")}</span><b>${num(v.drive_median_min)} ${t("min")}</b></div></div>`;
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
    const hh = Math.floor(hour), mm = Math.round((hour - hh) * 60);
    $("#sunlabel").textContent = "☀ " + num(String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0"));
  }
  document.querySelectorAll("#mode button").forEach((b) => (b.onclick = () => {
    if (mode === b.dataset.v) return; mode = b.dataset.v; store.set("bt-mode", mode); syncControls();
    map.setStyle(STYLE[mode]); }));
  document.querySelectorAll("#lens button").forEach((b) => (b.onclick = () => { lens = b.dataset.v; store.set("bt-lens", lens); syncControls(); draw(); }));
  $("#sun").oninput = (e) => { hour = +e.target.value; syncControls(); draw(); };
  $("#tilt").onclick = () => { tilted = !tilted; $("#tilt").classList.toggle("on", tilted); $("#tilt").setAttribute("aria-pressed", tilted);
    map.easeTo({ pitch: tilted ? 58 : 0, duration: 800 }); draw(); };
  // skyline: drop to street height and look across the city to the horizon
  $("#skyline").onclick = () => {
    if (!tilted) { tilted = true; $("#tilt").classList.add("on"); $("#tilt").setAttribute("aria-pressed", true); draw(); }
    map.easeTo({ pitch: 84, zoom: Math.max(map.getZoom(), 16.6), duration: 1600 });
  };
  $("#lang").onclick = () => { lang = lang === "bn" ? "en" : "bn"; store.set("bt-lang", lang); render(); };
  $("#grip").onclick = () => $("#panel").classList.toggle("min");

  function render() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-t]").forEach((el) => { const v = t(el.dataset.t); if (typeof v === "string") el.textContent = v; });
    $("#lang").textContent = lang === "bn" ? "EN" : "বাংলা";
    document.querySelectorAll("#nav button[data-a]").forEach((b) => { const l = t("nav")[b.dataset.a] + (b.dataset.k ? ` (${b.dataset.k})` : ""); b.title = l; b.setAttribute("aria-label", l); });
    syncControls();
    const s = data.summary; if (!s) return;
    $("#k1").textContent = fmt(s.buildings); $("#k2").textContent = fmt(s.roads_too_narrow); $("#k3").textContent = fmt(s.buildings_long_hose + s.buildings_beyond_long_hose);
    const tot = s.buildings_easy + s.buildings_long_hose + s.buildings_beyond_long_hose;
    $("#bands").innerHTML = [[s.buildings_easy, "var(--g)"], [s.buildings_long_hose, "var(--a)"], [s.buildings_beyond_long_hose, "var(--r)"]]
      .map(([v, c]) => `<i style="width:${Math.max(.6, v / tot * 100)}%;background:${c}"></i>`).join("");
    $("#verify").textContent = t("verify")({ n: fmt(data.verify.rays_checked), mm: num(data.verify.wall_position_error_max_mm.toFixed(1)) });
    if (sel && trip) renderDispatch(sel.c, sel.i, trip);
  }

  /* ---------- start ---------- */
  Promise.all(["buildings.json", "fire_summary.json", "verify.json", "fire_wards.json", "fire_stations.geojson", "wards.geojson"].map(json))
    .then(([idx, s, v, w, st, wg]) => {
      Object.assign(data, { index: idx, summary: s, verify: v, wards: w });
      stations = st.features.map((f) => ({ c: f.geometry.coordinates, name: f.properties.name }));
      stations.forEach((s) => { const el = document.createElement("div"); el.className = "stlabel"; el.textContent = s.name;
        new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -16] }).setLngLat(s.c).addTo(map); });
      wardsGeo = wg; if (map.isStyleLoaded()) styleBase();
      render(); loadVisible();
      gunzip("data/lanes.geojson.gz").then((buf) => { lanes = JSON.parse(new TextDecoder().decode(buf)).features.map((f) => ({ path: f.geometry.coordinates, ...f.properties })); draw(); });
      const fly = () => map.flyTo({ center: [88.3548, 22.5822], zoom: 16.3, pitch: 60, bearing: -28, duration: 5200, essential: true });
      if (!linked) { if (map.loaded()) setTimeout(fly, 400); else map.once("load", () => setTimeout(fly, 400)); }
    });
  render();
})();
