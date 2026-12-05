/* Mohanagar · What-if: widen a lane and see, exactly, which buildings come within reach.
   The browser edits the street graph (a widened lane's segments get the new clear width; lanes too narrow to be in the
   graph at all are added as new segments), runs the stations' shortest-path search again over the whole network, and
   measures the hose run again for every building near a street the vehicle can now reach: the same rule as
   tools/vehicles.py (straight distance from the building's walls to the nearest point the vehicle reaches). */
window.MHWhatIf = (api) => {
  const { map, $ } = api;
  const { PathLayer, ScatterplotLayer } = deck;
  const KX = 111320 * Math.cos(22.55 * Math.PI / 180), KY = 110540;
  const BD = "০১২৩৪৫৬৭৮৯";
  const L = () => api.lang();
  const num = (x) => (L() === "bn" ? String(x).replace(/\d/g, (d) => BD[d]) : String(x));
  const fmt = (x) => num(Number(x).toLocaleString("en-IN"));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const T = {
    en: {
      btn: "What if?", head: "What if a lane were wider?", help: "Tap a red or amber lane to choose it. Widen it, and the city is worked out again: the drive from every station and the hose run to every building near the change.",
      unnamed: "Unnamed lane", now: "Clear width now", len: "Length", to: "Widen to", apply: "Widen this lane", calc: "Working out the city again…",
      newly: (v) => `buildings come within 30 m of a ${v}`, rows: ["Need more than 30 m of hose", "More than 90 m away"],
      lane: (a, b, l) => `${a} m → ${b} m over ${l} m`, took: (s, n) => `Worked out again in ${s} s: the stations' shortest paths over ${n} street points, then the hose run for every building near the change.`,
      none: "No building gains: this lane does not yet join a street this vehicle can reach, or the buildings beside it are already within reach. Try widening the next lane too.",
      changes: "Changes", reset: "Reset all", remove: "Remove", note: "Widening a lane means removing encroachments or setting walls back. This shows the effect on reach only, not cost, ownership or what is practical on the ground.",
      legend: "Teal: buildings newly within 30 m", tooNarrowGraph: "Under 1.5 m: not in the street network yet; it is added as a new street when widened.",
      off: "Close", pick: "Tap a lane", need: (n) => `This vehicle needs ${n} m of clear lane.`, m: "m",
    },
    bn: {
      btn: "যদি…?", head: "গলি চওড়া হলে কী হত?", help: "একটি লাল বা কমলা গলিতে ট্যাপ করে বেছে নিন। চওড়া করলে শহরের হিসাব আবার হয়: প্রতিটি কেন্দ্র থেকে পথ, আর পরিবর্তনের কাছের প্রতিটি বাড়ি পর্যন্ত হোস।",
      unnamed: "নামহীন গলি", now: "এখন ফাঁকা চওড়া", len: "দৈর্ঘ্য", to: "চওড়া করে", apply: "গলিটি চওড়া করুন", calc: "শহরের হিসাব আবার হচ্ছে…",
      newly: (v) => `বাড়ি ${v} ৩০ মিটারের মধ্যে আসে`, rows: ["৩০ মিটারের বেশি হোস লাগবে", "৯০ মিটারের বেশি দূরে"],
      lane: (a, b, l) => `${a} মি → ${b} মি, ${l} মিটার জুড়ে`, took: (s, n) => `${s} সেকেন্ডে আবার হিসাব: ${n}টি রাস্তার বিন্দুতে কেন্দ্রগুলি থেকে সবচেয়ে ছোট পথ, তারপর পরিবর্তনের কাছের প্রতিটি বাড়ির হোস।`,
      none: "কোনও বাড়ির সুবিধা হয়নি: এই গলি এখনও এই গাড়ির পৌঁছোনো কোনও রাস্তার সঙ্গে যুক্ত নয়, বা পাশের বাড়িগুলি আগেই নাগালে। পরের গলিটিও চওড়া করে দেখুন।",
      changes: "পরিবর্তন", reset: "সব আগের মতো", remove: "বাদ দিন", note: "গলি চওড়া করা মানে দখল সরানো বা দেওয়াল পিছোনো। এখানে শুধু নাগালের ওপর প্রভাব দেখানো হয়েছে, খরচ, মালিকানা বা বাস্তবে কতটা সম্ভব তা নয়।",
      legend: "ফিরোজা: নতুন করে ৩০ মিটারের মধ্যে আসা বাড়ি", tooNarrowGraph: "১.৫ মিটারের কম: এখনও রাস্তার জালে নেই; চওড়া করলে নতুন রাস্তা হিসেবে যোগ হয়।",
      off: "বন্ধ", pick: "একটি গলিতে ট্যাপ করুন", need: (n) => `এই গাড়ির ${n} মিটার ফাঁকা গলি লাগে।`, m: "মি",
    },
  };
  const t = (k) => T[L()][k];

  let on = false, pick = null, target = 3, busy = false, result = null, tPulse = 0;
  const changes = [];                       // { lane, w }
  const changed = new Set();                // lanes that have been widened
  const base = {};                          // vehicle -> baseline drive times (seconds) over the unchanged graph

  /* ---------- the street graph, edited ---------- */
  let grid = null;
  function nodeGrid(g) {                    // real nodes in cells of about 5 m, for snapping a lane's points onto the graph
    if (grid) return grid;
    grid = new Map();
    for (let i = 0; i < g.N; i++) { const k = Math.floor(g.xy[2 * i] / 5e-5) + "," + Math.floor(g.xy[2 * i + 1] / 5e-5); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i); }
    return grid;
  }
  function snap(g, x, y, vmap) {
    const gx = Math.floor(x / 5e-5), gy = Math.floor(y / 5e-5); let best = -1, bd = 1.5;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of nodeGrid(g).get(gx + i + "," + (gy + j)) || []) {
      const d = Math.hypot((g.xy[2 * n] - x) * KX, (g.xy[2 * n + 1] - y) * KY); if (d < bd) { bd = d; best = n; } }
    if (best >= 0) return best;
    const key = x.toFixed(6) + "," + y.toFixed(6);
    if (!vmap.has(key)) { vmap.set(key, g.N + g.vxy.length); g.vxy.push([x, y]); }
    return vmap.get(key);
  }
  const addExtra = (g, a, b, tt, wdx) => { for (const [p, q] of [[a, b], [b, a]]) { let l = g.extra.get(p); if (!l) g.extra.set(p, (l = [])); l.push([q, tt, wdx]); } };
  function applyScenario(g) {
    if (!g.wd0) g.wd0 = g.wd.slice();
    g.wd.set(g.wd0); g.vxy = []; g.extra = new Map(); g.ok = {};
    const vmap = new Map(), O = api.O, v12 = 12 / 3.6;
    for (const { lane, w } of changes) {
      const wdx = Math.min(254, Math.floor(w * 10 + 1e-6));
      const ids = lane.path.map(([lon, lat]) => snap(g, lon - O[0], lat - O[1], vmap));
      for (let k = 1; k < ids.length; k++) {
        const a = ids[k - 1], b = ids[k]; if (a === b) continue;
        let done = false;
        if (a < g.N && b < g.N) for (const [p, q] of [[a, b], [b, a]]) for (let e = g.start[p]; e < g.start[p + 1]; e++) if (g.dst[e] === q) { if (g.wd[e] !== 255) g.wd[e] = Math.max(g.wd[e], wdx); g.ft[e] = 0; done = true; }
        if (!done) { const [x0, y0] = api.nodeXY(a), [x1, y1] = api.nodeXY(b); addExtra(g, a, b, Math.hypot((x1 - x0) * KX, (y1 - y0) * KY) / v12, wdx); }
      }
    }
  }
  // shortest drive time from the nearest station to every node, for one vehicle
  function search(g, v, wd, extra) {
    const M = g.N + (extra ? g.vxy.length : 0), need = Math.round(v.need * 10);
    const dist = new Float64Array(M).fill(Infinity), hn = new Int32Array(M * 2 + 64), hd = new Float64Array(M * 2 + 64); let hs = 0;
    const push = (n, d) => { let i = hs++; while (i > 0) { const p = (i - 1) >> 1; if (hd[p] <= d) break; hn[i] = hn[p]; hd[i] = hd[p]; i = p; } hn[i] = n; hd[i] = d; };
    for (const s of g.st) { dist[s] = 0; push(s, 0); }
    while (hs) {
      const a = hn[0], d = hd[0], ln = hn[--hs], ld = hd[hs]; let i = 0;
      while (true) { let c = 2 * i + 1; if (c >= hs) break; if (c + 1 < hs && hd[c + 1] < hd[c]) c++; if (hd[c] >= ld) break; hn[i] = hn[c]; hd[i] = hd[c]; i = c; }
      hn[i] = ln; hd[i] = ld;
      if (d > dist[a]) continue;
      if (a < g.N) for (let e = g.start[a]; e < g.start[a + 1]; e++) {
        if (wd[e] < need || (!v.foot && g.ft[e])) continue;
        const b = g.dst[e], nd = d + g.tt[e]; if (nd < dist[b]) { dist[b] = nd; push(b, nd); }
      }
      const ex = extra && g.extra.get(a);
      if (ex) for (const [b, tt, wdx] of ex) { if (wdx < need) continue; const nd = d + tt; if (nd < dist[b]) { dist[b] = nd; push(b, nd); } }
    }
    return dist;
  }

  /* ---------- buildings near new streets ---------- */
  let bgrid = null, bgridN = -1;
  function buildingGrid() {                 // building centres in 60 m cells, over the loaded chunks
    const cs = api.chunks().filter(Boolean);
    if (bgrid && bgridN === cs.length) return bgrid;
    bgrid = new Map(); bgridN = cs.length;
    for (const c of cs) for (let i = 0; i < c.n; i++) {
      const s0 = c.starts[i], s1 = c.starts[i + 1]; let x = 0, y = 0;
      for (let q = s0; q < s1; q++) { x += c.pos[2 * q]; y += c.pos[2 * q + 1]; }
      const k = Math.floor(x / (s1 - s0) * KX / 60) + "," + Math.floor(y / (s1 - s0) * KY / 60); let a = bgrid.get(k); if (!a) bgrid.set(k, (a = [])); a.push(c.k, i);
    }
    return bgrid;
  }
  function segSeg(ax, ay, bx, by, cx, cy, dx, dy) {         // shortest distance between two segments, in metres
    const cr = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
    const d1 = cr(ax, ay, bx, by, cx, cy), d2 = cr(ax, ay, bx, by, dx, dy), d3 = cr(cx, cy, dx, dy, ax, ay), d4 = cr(cx, cy, dx, dy, bx, by);
    if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
    const ps = (px, py, x0, y0, x1, y1) => { const vx = x1 - x0, vy = y1 - y0, l = vx * vx + vy * vy, u = l ? Math.max(0, Math.min(1, ((px - x0) * vx + (py - y0) * vy) / l)) : 0; return Math.hypot(px - x0 - u * vx, py - y0 - u * vy); };
    return Math.min(ps(ax, ay, cx, cy, dx, dy), ps(bx, by, cx, cy, dx, dy), ps(cx, cy, ax, ay, bx, by), ps(dx, dy, ax, ay, bx, by));
  }
  function polySeg(c, i, x0, y0, x1, y1) {                  // building outline to a street segment, metres; 0 if the street enters it
    const s0 = c.starts[i], s1 = c.starts[i + 1]; let best = Infinity, ins = false;
    for (let k = s0, j = s1 - 1; k < s1; j = k++) {
      const ax = c.pos[2 * j] * KX, ay = c.pos[2 * j + 1] * KY, bx = c.pos[2 * k] * KX, by = c.pos[2 * k + 1] * KY;
      best = Math.min(best, segSeg(ax, ay, bx, by, x0, y0, x1, y1));
      if ((ay > y0) !== (by > y0) && x0 < (bx - ax) * (y0 - ay) / (by - ay) + ax) ins = !ins;
    }
    return ins ? 0 : best;
  }

  /* ---------- run ---------- */
  function run() {
    if (busy) return; busy = true; result = null; render(); api.toast(t("calc"));
    setTimeout(() => api.graph().then((g) => {
      const t0 = performance.now(), vk = api.vehicle(), v = api.VEH[vk];
      for (const c of api.chunks()) if (c) delete c.S;
      if (!changes.length) { applyScenario(g); busy = false; api.toast(null); render(); api.redraw(); return; }
      if (!g.wd0) g.wd0 = g.wd.slice();
      if (!base[vk]) base[vk] = search(g, v, g.wd0, false);
      applyScenario(g);
      const d0 = base[vk], dS = search(g, v, g.wd, true), need = Math.round(v.need * 10);
      // streets this vehicle reaches now and did not before
      const segs = [];
      const xy = api.nodeXY;
      for (let a = 0; a < g.N; a++) {
        if (!isFinite(dS[a])) continue;
        for (let e = g.start[a]; e < g.start[a + 1]; e++) {
          const b = g.dst[e]; if (b < a) continue;
          if (g.wd[e] < need || (!v.foot && g.ft[e])) continue;
          const was = g.wd0[e] >= need && (v.foot || !g.ft[e]) && isFinite(d0[a]);
          if (!was) segs.push([a, b]);
        }
      }
      for (const [a, l] of g.extra) if (isFinite(dS[a])) for (const [b, , wdx] of l) if (wdx >= need && (b > a)) segs.push([a, b]);
      // the hose run again for every building within 95 m of such a street
      const G = buildingGrid(), cs = api.chunks(), seen = new Map();
      for (const [a, b] of segs) {
        const [ax, ay] = xy(a), [bx, by] = xy(b), x0 = ax * KX, y0 = ay * KY, x1 = bx * KX, y1 = by * KY;
        const gx0 = Math.floor((Math.min(x0, x1) - 95) / 60), gx1 = Math.floor((Math.max(x0, x1) + 95) / 60), gy0 = Math.floor((Math.min(y0, y1) - 95) / 60), gy1 = Math.floor((Math.max(y0, y1) + 95) / 60);
        for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
          const cell = G.get(gx + "," + gy); if (!cell) continue;
          for (let q = 0; q < cell.length; q += 2) {
            const c = cs[cell[q]], i = cell[q + 1], key = cell[q] * 1e7 + i, d = polySeg(c, i, x0, y0, x1, y1), was = seen.get(key);
            if (!was || d < was[0]) seen.set(key, [d, ax, ay, bx, by]);
          }
        }
      }
      let toEasy = 0, out90 = 0, fromLong = 0;
      for (const [key, [d, ax, ay, bx, by]] of seen) {
        const c = cs[Math.floor(key / 1e7)], i = key % 1e7, V = c.V[vk], old = V.hose[i];
        if (!(d < old - 0.5)) continue;                       // half a metre of margin: the browser measures in degrees, the model in UTM metres
        const nb = d <= 30 ? 0 : d <= 90 ? 1 : 2, ob = V.band[i]; if (nb >= ob) continue;
        if (!c.S) c.S = { band: V.band.slice(), hose: V.hose.slice(), hend: V.hend.slice(), imp: new Uint8Array(c.n) };
        // where the vehicle now stops: the point of the new street nearest the building's middle
        let mx = 0, my = 0; const s0 = c.starts[i], s1 = c.starts[i + 1]; for (let q = s0; q < s1; q++) { mx += c.pos[2 * q]; my += c.pos[2 * q + 1]; } mx /= s1 - s0; my /= s1 - s0;
        const vx = (bx - ax) * KX, vy = (by - ay) * KY, ll = vx * vx + vy * vy, u = ll ? Math.max(0, Math.min(1, ((mx - ax) * KX * vx + (my - ay) * KY * vy) / ll)) : 0;
        c.S.band[i] = nb; c.S.hose[i] = d; c.S.hend[2 * i] = ax + u * (bx - ax); c.S.hend[2 * i + 1] = ay + u * (by - ay); c.S.imp[i] = 1;
        if (c.ward[i] >= 65535) continue;                       // outside the 144 wards, as in the city totals
        if (nb === 0) toEasy++; if (ob === 2) out90++; if (ob >= 1 && nb === 0) fromLong++;
      }
      const s = api.summary(vk);
      result = { vk, toEasy, long: [s.buildings_long_hose + s.buildings_beyond_long_hose, s.buildings_long_hose + s.buildings_beyond_long_hose - fromLong],
                 beyond: [s.buildings_beyond_long_hose, s.buildings_beyond_long_hose - out90], ms: performance.now() - t0, nodes: g.N + g.vxy.length };
      busy = false; api.toast(null); render(); api.redraw();
    }), 30);
  }

  /* ---------- panel ---------- */
  const laneLen = (p) => { let l = 0; for (let k = 1; k < p.length; k++) l += Math.hypot((p[k][0] - p[k - 1][0]) * KX, (p[k][1] - p[k - 1][1]) * KY); return l; };
  function render() {
    const el = $("#whatif"); if (!el) return;
    el.hidden = !on; $("#wi-btn").classList.toggle("on", on); $("#wi-btn").setAttribute("aria-pressed", on);
    if (!on) return;
    const v = api.VEH[api.vehicle()], vn = api.vlabel(api.vehicle());
    let h = `<div class="wi-top"><h3>${t("head")}</h3><button class="wi-x" id="wi-off">${t("off")}</button></div><p class="small">${t("help")}</p>`;
    if (pick) {
      const min = Math.ceil((pick.w + 0.1) * 10) / 10;
      h += `<div class="wi-lane"><b>${esc(pick.name || t("unnamed"))}</b>
        <div class="rows"><div><span>${t("now")}</span><b>${num(pick.w.toFixed(2))} ${t("m")}</b></div><div><span>${t("len")}</span><b>${fmt(Math.round(laneLen(pick.path)))} ${t("m")}</b></div></div>
        ${pick.w < 1.5 ? `<p class="muted small">${t("tooNarrowGraph")}</p>` : ""}
        <label class="wi-sl"><span>${t("to")} <b id="wi-tv">${num(target.toFixed(1))}</b> ${t("m")}</span><input id="wi-t" type="range" min="${min}" max="8" step="0.1" value="${target}"></label>
        <p class="muted small">${t("need")(num(v.need.toFixed(1)))}</p>
        <button class="btn on wi-go" id="wi-go" ${busy ? "disabled" : ""}>${busy ? t("calc") : t("apply")}</button></div>`;
    } else h += `<p class="wi-pick">${t("pick")}</p>`;
    if (result && result.vk === api.vehicle()) {
      h += `<div class="wi-res"><div class="wi-big"><b>+${fmt(result.toEasy)}</b><span>${esc(t("newly")(L() === "en" ? vn.toLowerCase() : { engine: "দমকলের গাড়ির", tender: "ছোট টেন্ডারের", bike: "ফায়ার বাইকের" }[api.vehicle()]))}</span></div>
        <div class="rows"><div><span>${t("rows")[0]}</span><b>${fmt(result.long[0])} → ${fmt(result.long[1])}</b></div><div><span>${t("rows")[1]}</span><b>${fmt(result.beyond[0])} → ${fmt(result.beyond[1])}</b></div></div>
        ${result.toEasy === 0 ? `<p class="small">${t("none")}</p>` : `<p class="wi-leg"><i></i>${t("legend")}</p>`}
        <p class="muted small">${t("took")(num((result.ms / 1000).toFixed(2)), fmt(result.nodes))}</p></div>`;
    }
    if (changes.length) h += `<h4 class="wi-h">${t("changes")}</h4><ul class="wi-list">${changes.map((c, k) => `<li><span>${esc(c.lane.name || t("unnamed"))}<small>${t("lane")(num(c.lane.w.toFixed(1)), num(c.w.toFixed(1)), fmt(Math.round(laneLen(c.lane.path))))}</small></span><button data-k="${k}" class="wi-rm" title="${t("remove")}">×</button></li>`).join("")}</ul>
      <button class="btn wi-reset" id="wi-reset">${t("reset")}</button>`;
    h += `<p class="muted small">${t("note")}</p>`;
    el.innerHTML = h;
    const r = $("#wi-t"); if (r) r.oninput = () => { target = +r.value; $("#wi-tv").textContent = num(target.toFixed(1)); };
    const go = $("#wi-go"); if (go) go.onclick = () => { const k = changes.findIndex((c) => c.lane === pick); if (k >= 0) changes[k].w = target; else changes.push({ lane: pick, w: target }); changed.add(pick); run(); };
    $("#wi-off").onclick = () => set(false);
    const rs = $("#wi-reset"); if (rs) rs.onclick = () => { changes.length = 0; changed.clear(); result = null; run(); };
    el.querySelectorAll(".wi-rm").forEach((b) => (b.onclick = () => { const c = changes.splice(+b.dataset.k, 1)[0]; changed.delete(c.lane); run(); }));
  }
  function set(v) { on = v; if (!on) pick = null; render(); api.redraw(); if (on) api.graph(); }
  $("#wi-btn").onclick = () => set(!on);

  return {
    active: () => on,
    any: () => changes.length > 0,
    changed: (lane) => changed.has(lane),
    picking: () => on,
    run: () => run(), widen(lane, w) { changes.push({ lane, w }); changed.add(lane); pick = lane; target = w; run(); }, reset() { changes.length = 0; changed.clear(); result = null; run(); }, result: () => result, busy: () => busy,
    choose(lane) { pick = lane; target = Math.max(Math.ceil((lane.w + 0.1) * 10) / 10, api.VEH[api.vehicle()].need); const c = changes.find((c) => c.lane === lane); if (c) target = c.w; render(); api.redraw(); },
    scen: (c) => (changes.length && c.S ? c.S : null),
    onVehicle() { if (changes.length) run(); else render(); },
    onLang: render,
    layers() {
      const out = [];
      const wid = changes.map((c) => c.lane);
      if (on && pick && !changed.has(pick)) out.push(new PathLayer({ id: "wi-pick0", data: [pick], getPath: (d) => d.path, getColor: [255, 255, 255, 90], getWidth: 14, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
      if (wid.length) {
        out.push(new PathLayer({ id: "wi-glow", data: wid, getPath: (d) => d.path, getColor: [64, 224, 208, 110], getWidth: 24, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
        out.push(new PathLayer({ id: "wi-lanes", data: wid, getPath: (d) => d.path, getColor: [150, 255, 238, 255], getWidth: 8, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
      }
      if (on && pick) {
        out.push(new PathLayer({ id: "wi-pick", data: [pick], getPath: (d) => d.path, getColor: [255, 255, 255, 200], getWidth: 4, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
        out.push(new ScatterplotLayer({ id: "wi-ends", data: [pick.path[0], pick.path[pick.path.length - 1]], getPosition: (d) => d, getRadius: 6, radiusUnits: "pixels", getFillColor: [255, 255, 255], stroked: true, getLineColor: [64, 224, 208], lineWidthMinPixels: 3, parameters: { depthTest: false }, shadowEnabled: false }));
      }
      return out;
    },
  };
};
