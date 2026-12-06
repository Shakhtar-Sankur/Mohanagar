/* Ward Tracer: trace the 209 notified wards on real streets, checked against the official text. */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const SIDES = ["north", "east", "south", "west"];
  const SCOL = { north: "#2563eb", east: "#16a34a", south: "#dc2626", west: "#ea580c" };
  const TCOL = { north: "#1d4ed8", east: "#15803d", south: "#b91c1c", west: "#c2410c" };  // darker shades for text
  const KEY = "kwm-trace-v1";
  const K = 111320, COS = Math.cos((22.55 * Math.PI) / 180);
  const REGION_M = 3600;  // routing stays within this distance of the ward
  let net, names, hints, drafts, sched;
  let cur = 1, mode = "r", undo = [], markers = [], sugg = [], popup = null, lastChecks = null;
  const routeCache = new Map();

  /* ---------- storage ---------- */
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || { wards: {} }; } catch { state = { wards: {} }; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast("Could not save in this browser: export your work"); } };
  const W = () => state.wards[cur];
  function toast(s) { const el = $("#toast"); el.textContent = s; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2400); }

  /* ---------- network ---------- */
  async function loadNet() {
    // compressed download (4 MB instead of 9 MB), unpacked in the browser; plain file for older browsers
    let buf;
    if ("DecompressionStream" in window) {
      const r = await fetch("data/net.bin.gz");
      buf = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    } else buf = await (await fetch("data/net.bin")).arrayBuffer();
    const [NN, NE, NP, NW] = new Int32Array(buf, 0, 4);
    let o = 16;
    const nodes = new Int32Array(buf, o, NN * 2); o += NN * 8;
    const edges = new Int32Array(buf, o, NE * 5); o += NE * 20;
    const elen = new Float32Array(buf, o, NE); o += NE * 4;
    const pts = new Int32Array(buf, o, NP * 2); o += NP * 8;
    const wkind = new Uint8Array(buf, o, NW); o += NW + ((4 - (NW % 4)) % 4);
    const wname = new Int32Array(buf, o, NW);
    const start = new Int32Array(NN + 1);
    for (let e = 0; e < NE; e++) { start[edges[e * 5] + 1]++; start[edges[e * 5 + 1] + 1]++; }
    for (let i = 0; i < NN; i++) start[i + 1] += start[i];
    const adj = new Int32Array(NE * 2), fill = start.slice(0, NN);
    for (let e = 0; e < NE; e++) { adj[fill[edges[e * 5]]++] = e; adj[fill[edges[e * 5 + 1]]++] = e; }
    const CELL = 2000, grid = new Map();
    for (let i = 0; i < NN; i++) {
      const k = Math.floor(nodes[2 * i] / CELL) * 100000 + Math.floor(nodes[2 * i + 1] / CELL);
      let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i);
    }
    return { NN, NE, nodes, edges, elen, pts, wkind, wname, start, adj, grid, CELL };
  }
  const nodeLL = (i) => [net.nodes[2 * i] / 1e6, net.nodes[2 * i + 1] / 1e6];
  const meters = (a, b) => Math.hypot((a[0] - b[0]) * K * COS, (a[1] - b[1]) * K);
  function nearestNode(ll, maxM = 40) {
    const x = Math.round(ll[0] * 1e6), y = Math.round(ll[1] * 1e6);
    const cx = Math.floor(x / net.CELL), cy = Math.floor(y / net.CELL);
    let best = -1, bd = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const a = net.grid.get((cx + dx) * 100000 + cy + dy); if (!a) continue;
      for (const i of a) {
        const ddx = (net.nodes[2 * i] - x) * 1e-6 * K * COS, ddy = (net.nodes[2 * i + 1] - y) * 1e-6 * K, d = ddx * ddx + ddy * ddy;
        if (d < bd) { bd = d; best = i; }
      }
    }
    return Math.sqrt(bd) <= maxM ? best : -1;
  }
  function edgeCoords(e, from) {
    const gs = net.edges[e * 5 + 3], gl = net.edges[e * 5 + 4], out = [];
    for (let k = 0; k < gl; k++) out.push([net.pts[2 * (gs + k)] / 1e6, net.pts[2 * (gs + k) + 1] / 1e6]);
    if (from !== undefined && net.edges[e * 5] !== from) out.reverse();
    return out;
  }

  /* ---------- routing: Dijkstra preferring the roads the official text names ---------- */
  function preferred() {
    if (preferred.w === cur) return preferred.set;
    const set = new Set(), h = hints[cur];
    if (h) for (const sd of SIDES) for (const it of h.sides[sd] || []) for (const e of it.edges) set.add(e);
    preferred.w = cur; preferred.set = set; return set;
  }
  function route(src, dst) {
    const key = `${cur}:${src}-${dst}`;
    if (routeCache.has(key)) return routeCache.get(key);
    const pref = preferred(), anchor = region();
    const dist = new Map([[src, 0]]), prev = new Map(), done = new Set();
    const heap = [[0, src]];
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    let found = false;
    while (heap.length) {
      const [d, u] = pop();
      if (done.has(u)) continue; done.add(u);
      if (u === dst) { found = true; break; }
      for (let k = net.start[u]; k < net.start[u + 1]; k++) {
        const e = net.adj[k], a = net.edges[e * 5], b = net.edges[e * 5 + 1], v = a === u ? b : a;
        if (done.has(v)) continue;
        if (anchor && meters(nodeLL(v), anchor) > REGION_M) continue;
        const kind = net.wkind[net.edges[e * 5 + 2]];
        let c = net.elen[e] * (kind === 4 ? 1.5 : 1) * (pref.has(e) ? 0.15 : 1);
        const nd = d + c;
        if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, e); push([nd, v]); }
      }
    }
    let out = null;
    if (found) {
      const seq = []; let v = dst;
      while (v !== src) { const e = prev.get(v); const a = net.edges[e * 5], b = net.edges[e * 5 + 1]; const u = a === v ? b : a; seq.push([e, u]); v = u; }
      seq.reverse(); out = [];
      for (const [e, u] of seq) { const c = edgeCoords(e, u); out.push(...(out.length ? c.slice(1) : c)); }
    }
    routeCache.set(key, out);
    return out;
  }
  function region() {
    const h = hints[cur]; if (h) return h.anchor;
    const st = W(); if (st && st.pts.length) return [st.pts[0][0], st.pts[0][1]];
    return null;
  }

  /* ---------- the ward's ring ---------- */
  function legCoords(a, b, m) {
    if (m === "s" || a[2] < 0 || b[2] < 0) return [[a[0], a[1]], [b[0], b[1]]];
    return route(a[2], b[2]) || [[a[0], a[1]], [b[0], b[1]]];
  }
  function legs(st) {
    const out = [], n = st.pts.length;
    for (let i = 0; i < n - 1; i++) out.push({ i, c: legCoords(st.pts[i], st.pts[i + 1], st.legs[i]) });
    if (st.closed && n >= 3) out.push({ i: n - 1, c: legCoords(st.pts[n - 1], st.pts[0], st.legs[n - 1]) });
    return out;
  }
  function ringOf(st) {
    const L = legs(st), ring = [];
    for (const l of L) ring.push(...(ring.length ? l.c.slice(1) : l.c));
    if (st.closed && ring.length > 2) { const f = ring[0], z = ring[ring.length - 1]; if (f[0] !== z[0] || f[1] !== z[1]) ring.push(f); }
    return ring;
  }
  function snapshot() { undo.push(JSON.stringify(W() || null)); if (undo.length > 80) undo.shift(); }
  function ensure() { if (!W()) state.wards[cur] = { pts: [], legs: [], closed: false, status: "traced", note: "" }; return W(); }
  function changed() {
    const st = W();
    if (st) { st.updated = new Date().toISOString(); st.ring = st.closed ? ringOf(st) : null; if (st.status === "verified") st.status = "traced"; }
    save(); draw(); checks(); renderList();
  }

  /* ---------- map ---------- */
  const map = new maplibregl.Map({ container: "map", style: "https://tiles.openfreemap.org/styles/positron",
    center: [88.36, 22.55], zoom: 12, maxPitch: 0, dragRotate: false });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  map.addControl(new maplibregl.ScaleControl(), "bottom-right");
  const FC = (features) => ({ type: "FeatureCollection", features });
  function setData(id, d) { const s = map.getSource(id); if (s) s.setData(d); }

  function addLayers() {
    for (const id of ["old", "done", "draft", "hint", "ring", "ringfill"]) map.addSource(id, { type: "geojson", data: FC([]) });
    fetch("../data/wards144.geojson").then((r) => r.json()).then((d) => setData("old", d)).catch(() => {});
    map.addLayer({ id: "old", type: "line", source: "old", paint: { "line-color": "#64748b", "line-width": 0.8, "line-opacity": 0.45, "line-dasharray": [3, 2] } });
    map.addLayer({ id: "done-fill", type: "fill", source: "done", paint: { "fill-color": ["match", ["get", "status"], "verified", "#16a34a", "#2563eb"], "fill-opacity": 0.12 } });
    map.addLayer({ id: "done-line", type: "line", source: "done", paint: { "line-color": ["match", ["get", "status"], "verified", "#15803d", "#1d4ed8"], "line-width": 1.4 } });
    map.addLayer({ id: "done-label", type: "symbol", source: "done", layout: { "text-field": ["get", "ward"], "text-font": ["Noto Sans Bold"], "text-size": 12 }, paint: { "text-color": "#1e3a8a", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
    map.addLayer({ id: "draft", type: "line", source: "draft", paint: { "line-color": "#7c3aed", "line-width": 2, "line-dasharray": [1.5, 1.5], "line-opacity": 0.8 } });
    map.addLayer({ id: "hint", type: "line", source: "hint", paint: { "line-color": ["get", "col"], "line-width": 6, "line-opacity": 0.45 } });
    map.addLayer({ id: "ringfill", type: "fill", source: "ringfill", paint: { "fill-color": "#0f5257", "fill-opacity": 0.12 } });
    map.addLayer({ id: "ring", type: "line", source: "ring", paint: { "line-color": ["case", ["==", ["get", "m"], "s"], "#b45309", "#0f5257"], "line-width": 4,
      "line-dasharray": ["literal", [1, 0]] } });
  }

  function draw() {
    if (!map.getSource("ring")) return;
    const st = W();
    // other traced wards
    const others = Object.entries(state.wards).filter(([w, s]) => +w !== cur && s.closed && s.ring && s.ring.length > 3)
      .map(([w, s]) => ({ type: "Feature", properties: { ward: w, status: s.status }, geometry: { type: "Polygon", coordinates: [s.ring] } }));
    setData("done", FC(others));
    // draft
    const df = drafts[cur];
    setData("draft", FC(df && df.geometry ? [df] : []));
    // named roads
    const h = hints[cur], hf = [];
    if (h) for (const sd of SIDES) for (const it of h.sides[sd] || []) for (const e of it.edges)
      hf.push({ type: "Feature", properties: { col: SCOL[sd] }, geometry: { type: "LineString", coordinates: edgeCoords(e) } });
    setData("hint", FC(hf));
    // ring and markers
    markers.forEach((m) => m.remove()); markers = [];
    if (st) {
      setData("ring", FC(legs(st).map((l) => ({ type: "Feature", properties: { leg: l.i, m: st.legs[l.i] || "r" }, geometry: { type: "LineString", coordinates: l.c } }))));
      setData("ringfill", FC(st.closed && st.ring ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [st.ring] } }] : []));
      st.pts.forEach((p, i) => {
        const el = document.createElement("div"); el.className = "wp" + (i === 0 ? " first" : "");
        el.title = i === 0 ? "First corner: click to close the ring" : "Drag to move; right-click to delete";
        const mk = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([p[0], p[1]]).addTo(map);
        el.addEventListener("click", (ev) => { ev.stopPropagation(); if (i === 0 && !st.closed && st.pts.length >= 3) { snapshot(); st.closed = true; st.legs[st.pts.length - 1] = mode; changed(); toast("Ring closed"); } });
        el.addEventListener("contextmenu", (ev) => { ev.preventDefault(); ev.stopPropagation(); snapshot(); removePoint(i); });
        mk.on("dragend", () => { snapshot(); const ll = mk.getLngLat().toArray(); const n = nearestNode(ll); st.pts[i] = n >= 0 ? [...nodeLL(n), n] : [ll[0], ll[1], -1]; changed(); });
        markers.push(mk);
      });
    } else { setData("ring", FC([])); setData("ringfill", FC([])); }
    // suggested corners
    sugg.forEach((m) => m.remove()); sugg = [];
    if (h && h.corners && (!st || !st.pts.length)) h.corners.forEach((c, i) => {
      const el = document.createElement("div"); el.className = "sugg"; el.textContent = ["NE", "SE", "SW", "NW"][i];
      el.title = "Suggested corner: click to start from here";
      el.addEventListener("click", (ev) => { ev.stopPropagation(); addPoint(c, ev.altKey); });
      sugg.push(new maplibregl.Marker({ element: el }).setLngLat(c).addTo(map));
    });
  }

  function addPoint(ll, free) {
    const st = ensure();
    if (st.closed) return toast("The ring is closed. Click the line to add a corner on it");
    snapshot();
    const n = free ? -1 : nearestNode(ll);
    if (st.pts.length) st.legs[st.pts.length - 1] = mode;
    st.pts.push(n >= 0 ? [...nodeLL(n), n] : [ll[0], ll[1], -1]);
    changed();
  }
  function removePoint(i) {
    const st = W(); st.pts.splice(i, 1); st.legs.splice(i, 1);
    if (st.pts.length < 3) st.closed = false;
    changed();
  }

  map.on("click", (e) => {
    if (popup) { popup.remove(); popup = null; }
    const st = W();
    const hit = map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ["ring"] });
    if (hit.length && st) {
      const leg = hit[0].properties.leg, m = st.legs[leg] || "r";
      const div = document.createElement("div");
      div.innerHTML = `<button data-a="ins">Add a corner here</button><button data-a="mode">${m === "s" ? "Follow streets on this stretch" : "Straight line on this stretch"}</button>`;
      div.addEventListener("click", (ev) => {
        const a = ev.target.dataset.a; if (!a) return;
        snapshot();
        if (a === "ins") { const n = e.originalEvent.altKey ? -1 : nearestNode(e.lngLat.toArray());
          st.pts.splice(leg + 1, 0, n >= 0 ? [...nodeLL(n), n] : [e.lngLat.lng, e.lngLat.lat, -1]); st.legs.splice(leg + 1, 0, st.legs[leg] || "r"); }
        else st.legs[leg] = m === "s" ? "r" : "s";
        popup.remove(); popup = null; changed();
      });
      popup = new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setDOMContent(div).addTo(map);
      return;
    }
    addPoint(e.lngLat.toArray(), e.originalEvent.altKey);
  });

  /* ---------- checks against the official text ---------- */
  function checks() {
    const st = W(), list = [], h = hints[cur];
    const res = { closed: false, simple: false, overlap: 0, hits: {} };
    if (!st || !st.closed || !st.ring || st.ring.length < 4) {
      list.push(["warn", st && st.pts.length ? `Ring open: ${st.pts.length} corner(s). Click the first corner to close.` : "Nothing traced yet"]);
    } else {
      res.closed = true;
      const poly = turf.polygon([st.ring]);
      const kinks = turf.kinks(poly).features.length;
      res.simple = kinks === 0;
      list.push(res.simple ? ["ok", "Boundary does not cross itself"] : ["bad", `Boundary crosses itself at ${kinks} point(s)`]);
      const area = turf.area(poly) / 1e6; res.area = area;
      list.push(area > 0.03 && area < 8 ? ["ok", `Area ${area.toFixed(3)} km²`] : ["warn", `Area ${area.toFixed(3)} km²: unusual for a ward`]);
      let worst = 0, worstW = null;
      const bb = turf.bbox(poly);
      for (const [w, s] of Object.entries(state.wards)) {
        if (+w === cur || !s.closed || !s.ring || s.ring.length < 4) continue;
        const ob = turf.bbox(turf.lineString(s.ring));
        if (ob[0] > bb[2] || ob[2] < bb[0] || ob[1] > bb[3] || ob[3] < bb[1]) continue;
        try { const x = turf.intersect(turf.featureCollection([poly, turf.polygon([s.ring])])); if (x) { const f = turf.area(x) / 1e6 / area; if (f > worst) { worst = f; worstW = w; } } } catch {}
      }
      res.overlap = worst;
      list.push(worst < 0.01 ? ["ok", "No overlap with other traced wards"] : [worst < 0.05 ? "warn" : "bad", `Overlaps ward ${worstW} by ${(worst * 100).toFixed(1)}%`]);
      if (h) {
        const line = turf.lineString(st.ring); let named = 0, hit = 0;
        for (const sd of SIDES) (h.sides[sd] || []).forEach((it, k) => {
          if (!it.edges.length) return;
          named++;
          const samp = [];
          for (const e of it.edges.slice(0, 60)) for (const c of edgeCoords(e)) samp.push(c);
          const step = Math.max(1, Math.floor(samp.length / 40));
          let ok = false;
          for (let i = 0; i < samp.length && !ok; i += step) if (turf.pointToLineDistance(turf.point(samp[i]), line, { units: "meters" }) <= 25) ok = true;
          res.hits[`${sd}:${k}`] = ok; if (ok) hit++;
        });
        list.push(hit === named ? ["ok", `All ${named} mapped boundary roads lie on the line`] : ["warn", `${hit} of ${named} mapped boundary roads lie on the line (✗ marks the others)`]);
        const other = SIDES.reduce((n, sd) => n + (h.sides[sd] || []).filter((it) => !it.edges.length).length, 0);
        if (other) list.push(["warn", `${other} boundary item(s) are not in OpenStreetMap: check them by eye against the text`]);
      }
    }
    $("#checks").innerHTML = list.map(([c, t]) => `<li class="${c}">${t}</li>`).join("");
    lastChecks = res;
    const canVerify = res.closed && res.simple && res.overlap < 0.01;
    $("#verify").disabled = !canVerify || (st && st.status === "verified");
    $("#unverify").hidden = !(st && st.status === "verified");
    document.querySelectorAll(".chip[data-k]").forEach((el) => {
      el.classList.remove("hit", "nohit");
      if (res.closed && el.dataset.k in res.hits) el.classList.add(res.hits[el.dataset.k] ? "hit" : "nohit");
    });
  }

  /* ---------- panel ---------- */
  function status(w) {
    const s = state.wards[w];
    if (s && s.status === "verified") return "verified";
    if (s && s.closed) return "traced";
    return (hints[w] && hints[w].status) || "manual";
  }
  const LABEL = { verified: "verified", traced: "traced", "draft-strong": "strong draft", "draft-check": "draft to check", "draft-weak": "weak draft", manual: "no draft" };
  function renderWard() {
    const s = sched[cur] || {}, h = hints[cur], st = status(cur);
    const blocks = SIDES.map((sd) => {
      const items = h ? h.sides[sd] || [] : [];
      return `<div class="side-block" style="border-left:4px solid ${SCOL[sd]}"><b style="color:${TCOL[sd]}">${sd}</b>
        <div class="raw">${esc(s[sd] || "—")}</div>
        ${items.map((it, k) => `<span class="chip ${it.edges.length ? "ok" : it.status === "unmappable" ? "other" : "miss"}" data-k="${sd}:${k}" data-sd="${sd}" data-i="${k}"
          title="${it.edges.length ? "Found in OpenStreetMap: click to zoom" : it.status === "unmappable" ? "A mouza line, plot or description: trace it by eye" : "Not in OpenStreetMap near this ward: trace it by eye"}">${esc(it.name)}</span>`).join("")}
      </div>`;
    }).join("");
    $("#ward").innerHTML = `<h2 style="margin:6px 0 8px">Ward ${cur}<span class="status s-${st}">${LABEL[st]}</span></h2>${blocks}`;
    $("#note").value = (W() && W().note) || "";
    document.querySelectorAll(".chip[data-sd]").forEach((el) => el.addEventListener("click", () => {
      const it = h.sides[el.dataset.sd][+el.dataset.i]; if (!it.edges.length) return;
      const cs = it.edges.flatMap((e) => edgeCoords(e)); fit(cs);
    }));
  }
  function renderList() {
    const counts = { verified: 0, traced: 0 };
    for (let w = 1; w <= 209; w++) { const s = status(w); if (s in counts) counts[s]++; }
    $("#bar").style.width = `${(counts.verified / 209) * 100}%`;
    $("#prog").textContent = `${counts.verified} of 209 verified · ${counts.traced} traced, awaiting check`;
    renderWard(); checks();
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function fit(coords) {
    if (!coords.length) return;
    let b = [180, 90, -180, -90]; for (const [x, y] of coords) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 60, maxZoom: 17, duration: 600 });
  }
  function go(w) {
    cur = Math.min(209, Math.max(1, w)); $("#wardno").value = cur; undo = [];
    history.replaceState(null, "", `#${cur}`);
    renderList(); draw();
    const st = W(), df = drafts[cur], h = hints[cur];
    if (st && st.pts.length) fit(st.ring || st.pts);
    else if (df && df.geometry) fit(df.geometry.coordinates.flat(1));
    else if (h) { const a = h.anchor, d = 0.012; fit([[a[0] - d, a[1] - d], [a[0] + d, a[1] + d]]); }
  }

  /* ---------- controls ---------- */
  $("#prev").onclick = () => go(cur - 1);
  $("#next").onclick = () => go(cur + 1);
  $("#wardno").onchange = () => go(+$("#wardno").value || 1);
  $("#filter").onchange = (e) => {
    const want = e.target.value; e.target.value = "";
    for (let k = 1; k <= 209; k++) {
      const w = ((cur - 1 + k) % 209) + 1, s = status(w);
      if ((want === "todo" && s !== "verified") || (want === "strong" && s === "draft-strong") || (want === "check" && s === "draft-check")) return go(w);
    }
    toast("None left");
  };
  $("#mode").onclick = () => { mode = mode === "r" ? "s" : "r"; $("#mode").textContent = mode === "r" ? "Follow streets" : "Straight line"; $("#mode").classList.toggle("on", mode === "s"); };
  $("#undo").onclick = () => { if (!undo.length) return toast("Nothing to undo"); const s = JSON.parse(undo.pop()); if (s) state.wards[cur] = s; else delete state.wards[cur]; save(); draw(); checks(); renderList(); };
  $("#clear").onclick = () => { if (!W()) return; snapshot(); delete state.wards[cur]; save(); draw(); renderList(); };
  $("#fromDraft").onclick = () => {
    const h = hints[cur]; if (!h || !h.corners) return toast("No automatic draft for this ward: trace it by hand");
    snapshot();
    state.wards[cur] = { pts: h.corners.map((c) => { const n = nearestNode(c, 60); return n >= 0 ? [...nodeLL(n), n] : [c[0], c[1], -1]; }),
      legs: ["r", "r", "r", "r"], closed: true, status: "traced", note: (W() && W().note) || "" };
    changed(); fit(W().ring || []); toast("Draft loaded: check every side against the text");
  };
  $("#note").oninput = () => { const st = W(); if (st) { st.note = $("#note").value; save(); } };
  $("#verify").onclick = () => {
    const st = W(); if (!st) return;
    st.status = "verified"; st.verified_at = new Date().toISOString(); st.checks = lastChecks;
    save(); draw(); renderList(); toast(`Ward ${cur} verified`);
  };
  $("#unverify").onclick = () => { const st = W(); if (st) { st.status = "traced"; save(); renderList(); draw(); } };
  $("#export").onclick = () => {
    const feats = Object.entries(state.wards).filter(([, s]) => s.closed && s.ring).sort((a, b) => a[0] - b[0]).map(([w, s]) => ({
      type: "Feature", properties: { ward: +w, status: s.status, note: s.note || "", updated: s.updated, verified_at: s.verified_at || null,
        area_km2: +(turf.area(turf.polygon([s.ring])) / 1e6).toFixed(3), waypoints: s.pts, legs: s.legs,
        method: "Traced on OpenStreetMap streets against Schedule II, Notification No. 1728/UDMA-15011(22)/57/2026-LS-MA SEC" },
      geometry: { type: "Polygon", coordinates: [s.ring.map(([x, y]) => [+x.toFixed(6), +y.toFixed(6)])] } }));
    const blob = new Blob([JSON.stringify({ type: "FeatureCollection", features: feats })], { type: "application/geo+json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `wards209-${new Date().toISOString().slice(0, 10)}.geojson`; a.click();
    toast(`Exported ${feats.length} ward(s)`);
  };
  $("#import").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text()); let n = 0;
      for (const ft of d.features || []) {
        const p = ft.properties || {}; if (!p.ward) continue;
        state.wards[p.ward] = p.waypoints ? { pts: p.waypoints, legs: p.legs || [], closed: true, status: p.status || "traced", note: p.note || "", updated: p.updated, verified_at: p.verified_at, ring: ft.geometry.coordinates[0] }
          : { pts: ft.geometry.coordinates[0].slice(0, -1).map(([x, y]) => [x, y, -1]), legs: [], closed: true, status: "traced", note: p.note || "", ring: ft.geometry.coordinates[0] };
        n++;
      }
      save(); go(cur); toast(`Imported ${n} ward(s)`);
    } catch { toast("That file could not be read"); }
    e.target.value = "";
  };
  document.addEventListener("keydown", (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); $("#undo").click(); }
    else if (e.key === "l" || e.key === "L") $("#mode").click();
    else if (e.key === "n" || e.key === "N") go(cur + 1);
    else if (e.key === "p" || e.key === "P") go(cur - 1);
    else if (e.key === "Enter") { const st = W(); if (st && !st.closed && st.pts.length >= 3) { snapshot(); st.closed = true; st.legs[st.pts.length - 1] = mode; changed(); } }
    else if (e.key === "Escape" && popup) { popup.remove(); popup = null; }
  });

  /* ---------- start ---------- */
  Promise.all([
    loadNet(),
    fetch("data/names.json").then((r) => r.json()),
    fetch("data/hints.json").then((r) => r.json()),
    fetch("data/drafts.geojson").then((r) => r.json()),
    fetch("data/schedule.json").then((r) => r.json()),
    new Promise((res) => map.on("load", res)),
  ]).then(([n, nm, h, d, s]) => {
    net = n; names = nm; hints = h; sched = s;
    drafts = {}; for (const f of d.features) drafts[f.properties.ward] = f;
    addLayers();
    $("#loading").classList.add("done");
    go(+(location.hash.slice(1)) || 1);
  }).catch((err) => { $("#loadmsg").textContent = "Could not load: " + err.message; });
})();
