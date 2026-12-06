/* Mohanagar · Wards module: all 144 wards of the Kolkata Municipal Corporation inside the 3D city.
   Search (ward, area, road, police station, constituency, PIN, place), ward columns at city scale, and a focus view:
   the chosen ward's buildings stay lit while the rest of the city greys out, a light curtain stands on its boundary,
   and a searched place gets a beacon. Data: the Kolkata Ward Map (tools/import_wards.py). */
window.MHWards = (api) => {
  const { map, $, store } = api;
  const { SolidPolygonLayer, PathLayer, TextLayer, ScatterplotLayer } = deck;
  const BD = "০১২৩৪৫৬৭৮৯";
  const L = () => api.lang();
  const num = (x) => (L() === "bn" ? String(x).replace(/\d/g, (d) => BD[d]) : String(x));
  const fmt = (x) => num(Number(x).toLocaleString("en-IN"));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const VEHS = ["engine", "tender", "bike"];
  const norm = (w) => (w >= 142 && w <= 144 ? 142 : w);
  const label = (w) => num(w === 142 ? "142–144" : w);

  const T = {
    en: {
      eyebrow: "Module 2 · Wards", title: "All 144 wards, in 3D",
      ph: "Ward, area, road, PIN or place", lead: "Search above, tap a ward, or pick one from the list. Zoom out to compare the wards as columns; zoom in to walk their streets.",
      mReach: "Hard to reach", mDens: "People per km²", mPop: "People", cols: "Ward columns",
      lgReach: (v) => `Share of buildings a ${v} cannot get within 30 m of`, lgDens: "People per km², 2011 Census", lgPop: "People, 2011 Census", lgNone: "Grey: no figure (streets too thinly mapped, or Joka, formed after the 2011 Census)",
      all: "All wards", rank: "Rank", ward: "Ward", area: "Area", value: "Figure", borough: "Borough",
      rankOf: (r, n) => `rank ${r} of ${n}`, back: "All wards",
      fire: "Fire Reach", fHead: ["Vehicle", ">30 m hose", ">90 m", "Narrow lanes", "Drive"], min: "min",
      fRankNote: (n) => `Rank 1 has the largest share of buildings a fire engine cannot get within 30 m of, among the ${n} wards whose streets are mapped well enough to compare.`,
      fThin: "Streets here are thinly mapped for so many buildings, so some hose runs may really be shorter than shown. Not ranked until its lanes are mapped.",
      fSparse: "Few buildings are mapped in this ward, so these figures say little yet.",
      water: "Typical distance to water", green: "Parks and woods", wateronly: "Water bodies",
      bld: (n, k, a, h, s) => `${n} buildings (${k} per km²): ${a} traced by machine from satellite images where the open map had none. Heights: ${h} mapped, ${s} satellite estimates.`,
      census: "2011 Census", pop: "people", dens: "per km²", lit: "literacy", sex: "women per 1,000 men",
      censusNote: "Census of India 2011, as cited on each ward's Wikipedia page. Wards 142–144 were formed from Joka in 2012 and have no Census figures.",
      neighbourhoods: "Neighbourhoods", assembly: "Assembly constituency", loksabha: "Lok Sabha constituency", police: "Police stations", bounds: "Boundaries",
      nbrs: "Neighbouring wards", places: "Mapped public places", edu: "schools & colleges", health: "hospitals & clinics", parks: "parks", safety: "police & fire",
      placesNote: "As mapped in OpenStreetMap, which is incomplete in Kolkata.",
      walk: "Walk its streets", orbit: "Orbit", reach: "Fire Reach here", link: "Copy link", wiki: "Wikipedia", copied: "Link copied",
      joka: "Wards 142, 143 and 144 were formed from Joka in 2012; no open map has their separate lines yet, so they are shown as one area.",
      searched: "You searched", tapped: "Place on the map", send: "Send a fire engine here", sending: "Finding the nearest building…", noBld: "No building found within 120 m of this point",
      through: { road: "runs through wards", area: "is in wards", assembly: "covers wards", loksabha: "covers wards", police: "serves wards" },
      types: { ward: "Ward", area: "Area", road: "Street", assembly: "Assembly constituency", loksabha: "Lok Sabha constituency", police: "Police station", place: "Place", outside: "Outside the Corporation", coord: "Coordinates" },
      kmc: "Kolkata Municipal Corporation", jokaShown: "Joka (wards 142–144, shown as one)", wardRange: "Wards run from 1 to 144",
      noRes: "No match in Kolkata", searchDown: "Place search is not available right now", outside: "is outside the Kolkata Municipal Corporation",
      src: "Wards: DataMeet (CC BY-SA). Ward facts: each ward's Wikipedia page. Places search: Photon (OpenStreetMap). Fire Reach: Mohanagar.",
      tWard: "Ward", t209: "New 209 wards", tData: "About & data",
      n209: "<b>Notified, not yet in force for elections.</b> The State notified a new map of <b>209 wards</b> on 11 September 2026 (No. 1728/UDMA-15011(22)/57/2026-LS-MA SEC). On 30 November 2026 the Supreme Court said no election notification may issue until the Calcutta High Court decides the challenge to it.",
      q209: "Search a road, canal or railway in the official list", q209ph: "e.g. Rash Behari Avenue", newWard: "New ward",
      none209: (v) => `No boundary in the official list mentions “${v}”. Only the roads that form ward boundaries are listed, not roads inside a ward.`,
      first40: "Showing the first 40. Type more of the name to narrow it down.", side: { north: "north", south: "south", east: "east", west: "west" },
      tracer: "Open the Ward Tracer →",
      tracerNote: "The Ward Tracer drafts each new ward from the official text on real streets, and checks every named road against the line. New ward lines are drawn on the map only once each one is verified. Source: <a href=\"https://www.kmcgov.in/KMCPortal/downloads/1728_UDMA_KMC_Act_Schedule_II_Amendment.pdf\" target=\"_blank\" rel=\"noopener\">official notification (kmcgov.in)</a>.",
      n209short: "In the notified 209-ward list", new209: (n) => `New ward ${n}`,
      locate: "Find my ward", locating: "Finding your location…", noLoc: "Location is not available on this device", locFail: "Could not get your location",
      youOutside: "You seem to be outside the Kolkata Municipal Corporation area", you: "You are here",
      pins: "Public places", pinsOn: "Public places shown", pinsOff: "Public places hidden",
      cat: { Education: "School or college", Health: "Hospital or clinic", Safety: "Police or fire", Civic: "Civic office", Market: "Market", Park: "Park" },
      share: "Share", print: "Print ward sheet", recent: "Recent", popups: "Allow pop-ups to print",
      sheetTitle: "Ward sheet", sheetFoot: "Independent public map, not an official Corporation document. Wards: DataMeet (CC BY-SA 2.5 IN). © OpenStreetMap contributors.",
      fSheet: (v) => `Fire Reach (${v})`, fSheetRow: (a, b, d, l) => `${a} need a 30–90 m hose, ${b} beyond 90 m; typical drive ${d} min; ${l} lanes too narrow`,
      tapWard: "Tap a ward to open it", tip: (w, v) => `Ward ${w} · ${v}`,
    },
    bn: {
      eyebrow: "মডিউল ২ · ওয়ার্ড", title: "১৪৪টি ওয়ার্ড, ৩ডি-তে",
      ph: "ওয়ার্ড, এলাকা, রাস্তা, পিন বা জায়গা", lead: "উপরে খুঁজুন, কোনও ওয়ার্ডে ট্যাপ করুন, বা তালিকা থেকে বেছে নিন। দূর থেকে ওয়ার্ডগুলি স্তম্ভ হিসেবে তুলনা করুন; কাছে এলে তাদের রাস্তায় হাঁটুন।",
      mReach: "দুর্গম", mDens: "প্রতি বর্গকিমিতে জন", mPop: "জনসংখ্যা", cols: "ওয়ার্ড স্তম্ভ",
      lgReach: (v) => `যে অংশের বাড়ির ৩০ মিটারের মধ্যে ${v} পৌঁছোয় না`, lgDens: "প্রতি বর্গকিমিতে জন, ২০১১ জনগণনা", lgPop: "জনসংখ্যা, ২০১১ জনগণনা", lgNone: "ধূসর: তথ্য নেই (রাস্তা কম মানচিত্রে আছে, বা জোকা, ২০১১-র পরে তৈরি)",
      all: "সব ওয়ার্ড", rank: "ক্রম", ward: "ওয়ার্ড", area: "এলাকা", value: "সংখ্যা", borough: "বরো",
      rankOf: (r, n) => `${n}টির মধ্যে ${r} নম্বর`, back: "সব ওয়ার্ড",
      fire: "দমকলের নাগাল", fHead: ["গাড়ি", ">৩০ মি. হোস", ">৯০ মি.", "সরু গলি", "সময়"], min: "মিনিট",
      fRankNote: (n) => `রাস্তা যথেষ্ট মানচিত্রে আছে এমন ${n}টি ওয়ার্ডের মধ্যে, ১ নম্বরে সবচেয়ে বেশি অংশের বাড়ির ৩০ মিটারের মধ্যে দমকলের গাড়ি পৌঁছোয় না।`,
      fThin: "এত বাড়ির তুলনায় এখানে মানচিত্রে রাস্তা কম, তাই কিছু হোসের দূরত্ব আসলে কম হতে পারে। গলি মানচিত্রে না আসা পর্যন্ত ক্রম দেওয়া হয়নি।",
      fSparse: "এই ওয়ার্ডে মানচিত্রে খুব কম বাড়ি, তাই এই সংখ্যাগুলি এখনও বেশি কিছু বলে না।",
      water: "জলের সাধারণ দূরত্ব", green: "পার্ক ও বাগান", wateronly: "জলাশয়",
      bld: (n, k, a, h, s) => `${n}টি বাড়ি (প্রতি বর্গকিমিতে ${k}টি): ${a}টি উন্মুক্ত মানচিত্রে না থাকায় উপগ্রহচিত্র থেকে যন্ত্রে আঁকা। উচ্চতা: ${h}টি মাপা, ${s}টি উপগ্রহ থেকে অনুমান।`,
      census: "২০১১ জনগণনা", pop: "জন", dens: "প্রতি বর্গকিমি", lit: "সাক্ষরতা", sex: "প্রতি ১,০০০ পুরুষে মহিলা",
      censusNote: "ভারতের জনগণনা ২০১১, প্রতিটি ওয়ার্ডের উইকিপিডিয়া পাতায় উদ্ধৃত। ১৪২–১৪৪ নম্বর ওয়ার্ড ২০১২-তে জোকা থেকে তৈরি, তাই জনগণনার তথ্য নেই।",
      neighbourhoods: "পাড়া ও এলাকা", assembly: "বিধানসভা কেন্দ্র", loksabha: "লোকসভা কেন্দ্র", police: "থানা", bounds: "সীমানা",
      nbrs: "পাশের ওয়ার্ড", places: "মানচিত্রে চিহ্নিত জনপরিষেবা", edu: "স্কুল ও কলেজ", health: "হাসপাতাল ও ক্লিনিক", parks: "পার্ক", safety: "থানা ও দমকল",
      placesNote: "ওপেনস্ট্রিটম্যাপে যা চিহ্নিত আছে; কলকাতায় তা অসম্পূর্ণ।",
      walk: "রাস্তায় হাঁটুন", orbit: "চারপাশে ঘুরুন", reach: "এখানে দমকলের নাগাল", link: "লিংক কপি", wiki: "উইকিপিডিয়া", copied: "লিংক কপি হয়েছে",
      joka: "১৪২, ১৪৩ ও ১৪৪ নম্বর ওয়ার্ড ২০১২ সালে জোকা থেকে তৈরি; এদের আলাদা সীমানার উন্মুক্ত মানচিত্র এখনও নেই, তাই একসঙ্গে দেখানো হয়েছে।",
      searched: "আপনি খুঁজেছেন", tapped: "মানচিত্রের জায়গা", send: "এখানে দমকলের গাড়ি পাঠান", sending: "নিকটতম বাড়ি খোঁজা হচ্ছে…", noBld: "এই জায়গার ১২০ মিটারের মধ্যে কোনও বাড়ি পাওয়া যায়নি",
      through: { road: "এই ওয়ার্ডগুলির মধ্য দিয়ে গেছে", area: "এই ওয়ার্ডগুলিতে", assembly: "অন্তর্ভুক্ত ওয়ার্ড", loksabha: "অন্তর্ভুক্ত ওয়ার্ড", police: "যে ওয়ার্ডগুলিতে পরিষেবা দেয়" },
      types: { ward: "ওয়ার্ড", area: "এলাকা", road: "রাস্তা", assembly: "বিধানসভা কেন্দ্র", loksabha: "লোকসভা কেন্দ্র", police: "থানা", place: "জায়গা", outside: "পুরসভার বাইরে", coord: "স্থানাঙ্ক" },
      kmc: "কলকাতা পুরসভা", jokaShown: "জোকা (১৪২–১৪৪, একসঙ্গে)", wardRange: "ওয়ার্ড নম্বর ১ থেকে ১৪৪",
      noRes: "কলকাতায় কিছু পাওয়া গেল না", searchDown: "এখন জায়গা খোঁজা যাচ্ছে না", outside: "কলকাতা পুরসভা এলাকার বাইরে",
      src: "ওয়ার্ড: DataMeet (CC BY-SA)। ওয়ার্ডের তথ্য: প্রতিটি ওয়ার্ডের উইকিপিডিয়া পাতা। জায়গা খোঁজা: Photon (OpenStreetMap)। দমকলের নাগাল: মহানগর।",
      tWard: "ওয়ার্ড", t209: "নতুন ২০৯ ওয়ার্ড", tData: "তথ্য ও ডাউনলোড",
      n209: "<b>বিজ্ঞপ্তি জারি হয়েছে, তবে নির্বাচনের জন্য এখনও কার্যকর নয়।</b> রাজ্য সরকার ১১ সেপ্টেম্বর ২০২৬ তারিখে <b>২০৯টি ওয়ার্ডের</b> নতুন মানচিত্রের বিজ্ঞপ্তি জারি করেছে (নং 1728/UDMA-15011(22)/57/2026-LS-MA SEC)। ৩০ নভেম্বর ২০২৬ সুপ্রিম কোর্ট জানিয়েছে, এ নিয়ে মামলায় কলকাতা হাইকোর্টের সিদ্ধান্তের আগে নির্বাচনের বিজ্ঞপ্তি জারি করা যাবে না।",
      q209: "সরকারি তালিকায় রাস্তা, খাল বা রেললাইন খুঁজুন", q209ph: "যেমন Rash Behari Avenue", newWard: "নতুন ওয়ার্ড",
      none209: (v) => `সরকারি তালিকায় “${v}” কোনও সীমানায় নেই। শুধু যে রাস্তাগুলি ওয়ার্ডের সীমানা, সেগুলিই তালিকায় আছে।`,
      first40: "প্রথম ৪০টি দেখানো হচ্ছে। আরও লিখে খোঁজ ছোট করুন।", side: { north: "উত্তর", south: "দক্ষিণ", east: "পূর্ব", west: "পশ্চিম" },
      tracer: "ওয়ার্ড ট্রেসার খুলুন →",
      tracerNote: "ওয়ার্ড ট্রেসার সরকারি পাঠ থেকে আসল রাস্তায় প্রতিটি নতুন ওয়ার্ডের খসড়া আঁকে এবং প্রতিটি উল্লিখিত রাস্তা রেখার সঙ্গে মিলিয়ে দেখে। প্রতিটি যাচাই হলে তবেই নতুন সীমানা মানচিত্রে আঁকা হবে। সূত্র: <a href=\"https://www.kmcgov.in/KMCPortal/downloads/1728_UDMA_KMC_Act_Schedule_II_Amendment.pdf\" target=\"_blank\" rel=\"noopener\">সরকারি বিজ্ঞপ্তি (kmcgov.in)</a>।",
      n209short: "বিজ্ঞাপিত ২০৯ ওয়ার্ডের তালিকায়", new209: (n) => `নতুন ওয়ার্ড ${n}`,
      locate: "আমার ওয়ার্ড", locating: "আপনার অবস্থান খোঁজা হচ্ছে…", noLoc: "এই ডিভাইসে অবস্থান পাওয়া যাচ্ছে না", locFail: "অবস্থান পাওয়া গেল না",
      youOutside: "আপনি সম্ভবত কলকাতা পুরসভা এলাকার বাইরে আছেন", you: "আপনি এখানে",
      pins: "জনপরিষেবা", pinsOn: "জনপরিষেবা দেখানো হচ্ছে", pinsOff: "জনপরিষেবা লুকোনো হয়েছে",
      cat: { Education: "স্কুল বা কলেজ", Health: "হাসপাতাল বা ক্লিনিক", Safety: "থানা বা দমকল", Civic: "নাগরিক দপ্তর", Market: "বাজার", Park: "পার্ক" },
      share: "শেয়ার", print: "ওয়ার্ড শিট প্রিন্ট", recent: "সাম্প্রতিক", popups: "প্রিন্ট করতে পপ-আপ চালু করুন",
      sheetTitle: "ওয়ার্ড শিট", sheetFoot: "স্বাধীন সর্বজনীন মানচিত্র, পুরসভার সরকারি নথি নয়। ওয়ার্ড: DataMeet (CC BY-SA 2.5 IN)। © ওপেনস্ট্রিটম্যাপ অবদানকারীরা।",
      fSheet: (v) => `দমকলের নাগাল (${v})`, fSheetRow: (a, b, d, l) => `${a}টি বাড়িতে ৩০–৯০ মিটার হোস, ${b}টিতে ৯০ মিটারের বেশি; সাধারণ সময় ${d} মিনিট; ${l}টি খুব সরু গলি`,
      tapWard: "খুলতে একটি ওয়ার্ডে ট্যাপ করুন", tip: (w, v) => `ওয়ার্ড ${w} · ${v}`,
    },
  };
  const t = (k) => T[L()][k];

  /* ---------- data ---------- */
  const D = { geo: null };
  let loading = null;
  const ranks = {}, nbrs = {};
  function load() {
    if (loading) return loading;
    const j = (f) => fetch("data/" + f).then((r) => r.json());
    loading = Promise.all([j("wardinfo.json"), j("search.json"), j("ward_labels.geojson"), j("ward_fire.json")]).then(([info, search, lab, fire]) => {
      Object.assign(D, { info, search, fire, labels: lab.features.map((f) => ({ w: f.properties.ward, at: f.geometry.coordinates, l: f.properties.label, lb: f.properties.label_bn })) });
      j("schedule209.json").then((x) => { D.s209 = x; if ($("#q209").value) render209($("#q209").value); });
      j("boroughs.geojson").then((b) => { D.boroughs = b.features.flatMap((f) => rings(f.geometry)); api.draw(); });
      j("places.geojson").then((p) => { D.places = p.features.map((f) => ({ ...f.properties, at: f.geometry.coordinates })); api.draw(); if (sel != null && !many) card(); });
      return geoReady.then(() => { build(); api.draw(); });
    });
    return loading;
  }
  let geoOk; const geoReady = new Promise((ok) => (geoOk = ok));
  function setGeo(g) { D.geo = g; geoOk(); }
  const rings = (g) => (g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : []);
  const polys = (g) => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []);
  function build() {
    D.byWard = {}; D.cols = []; D.lines = []; D.bbox = {};
    for (const f of D.geo.features) {
      const w = f.properties.ward; D.byWard[w] = f;
      for (const p of polys(f.geometry)) D.cols.push({ w, poly: p });
      for (const r of rings(f.geometry)) D.lines.push({ w, path: r });
      let b = [180, 90, -180, -90]; for (const r of rings(f.geometry)) for (const c of r) b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])];
      D.bbox[w] = b;
    }
    for (const k of ["pop", "density", "literacy"]) {
      const has = D.geo.features.filter((f) => f.properties[k] != null && f.properties[k] !== "").sort((a, b) => b.properties[k] - a.properties[k]);
      ranks[k] = { n: has.length, of: new Map(has.map((f, i) => [f.properties.ward, i + 1])) };
    }
    // neighbours: wards sharing at least two boundary points
    const own = new Map(), key = (c) => c[0].toFixed(4) + "," + c[1].toFixed(4);
    for (const f of D.geo.features) for (const r of rings(f.geometry)) for (const c of r) { const k = key(c); if (!own.has(k)) own.set(k, new Set()); own.get(k).add(f.properties.ward); }
    const sh = {};
    for (const s of own.values()) if (s.size > 1) for (const a of s) for (const b of s) if (a !== b) { sh[a] = sh[a] || new Map(); sh[a].set(b, (sh[a].get(b) || 0) + 1); }
    for (const a in sh) nbrs[a] = [...sh[a]].filter(([, n]) => n >= 2).map(([b]) => b).sort((x, y) => x - y);
  }

  /* ---------- metrics ---------- */
  let metric = ["reach", "density", "pop"].includes(store.get("bt-wmetric")) ? store.get("bt-wmetric") : "reach";
  let colsOn = store.get("bt-wcols") !== "0";
  function share(w, v = api.vehicle()) {
    const r = D.fire && D.fire.wards[String(w)];
    if (!r || !r[v] || !r.buildings) return null;
    return (r[v][0] + r[v][1]) / r.buildings * 100;
  }
  const eligible = (w) => { const r = D.fire && D.fire.wards[String(w)]; return !!r && r.buildings >= D.fire.meta.min_buildings_for_rank && !r.streets_thin; };
  function value(w) {
    if (metric === "reach") return eligible(w) ? share(w) : null;
    const p = D.byWard && D.byWard[w] && D.byWard[w].properties;
    const x = p && p[metric === "density" ? "density" : "pop"];
    return x == null || x === "" ? null : +x;
  }
  let rankCache = { key: "", list: [], max: 1, of: new Map() };
  function ranking() {
    const key = metric + api.vehicle();
    if (rankCache.key !== key && D.geo) {
      const list = D.geo.features.map((f) => f.properties.ward).map((w) => [w, value(w)]).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]);
      rankCache = { key, list, max: list.length ? list[0][1] : 1, of: new Map(list.map(([w], i) => [w, i + 1])) };
    }
    return rankCache;
  }
  const RAMP = {
    reach: [[0, [61, 220, 151]], [0.45, [255, 196, 82]], [0.75, [255, 120, 60]], [1, [235, 50, 50]]],
    density: [[0, [36, 64, 128]], [0.5, [78, 146, 238]], [1, [196, 232, 255]]],
    pop: [[0, [62, 40, 118]], [0.5, [150, 92, 222]], [1, [244, 196, 255]]],
  };
  function ramp(x) {
    const s = RAMP[metric]; x = Math.max(0, Math.min(1, x));
    for (let i = 1; i < s.length; i++) if (x <= s[i][0]) { const [a, ca] = s[i - 1], [b, cb] = s[i], f = (x - a) / (b - a); return ca.map((c, k) => Math.round(c + f * (cb[k] - c))); }
    return s[s.length - 1][1];
  }
  const fmtVal = (v) => (v == null ? "—" : metric === "reach" ? num(v.toFixed(1)) + "%" : fmt(Math.round(v)));

  /* ---------- state ---------- */
  let active = false, sel = null, many = null, spot = null, point = null, pointT0 = 0, pointInfo = null, grow = 1, growT0 = 0;
  const colsVisible = () => active && colsOn && D.cols && map.getZoom() < 13.6;
  const curtainStrips = new Map();
  function curtain(w) {        // a thin wall along the ward's boundary: one narrow strip for every edge
    if (curtainStrips.has(w)) return curtainStrips.get(w);
    const f = D.byWard[w], out = [], k = 1 / (111320 * Math.cos(22.55 * Math.PI / 180)), kk = 1 / 110540, half = 1.2;
    for (const r of rings(f.geometry)) for (let i = 1; i < r.length; i++) {
      const [x0, y0] = r[i - 1], [x1, y1] = r[i], dx = (x1 - x0) / k, dy = (y1 - y0) / kk, l = Math.hypot(dx, dy); if (l < 0.5) continue;
      const nx = -dy / l * half * k, ny = dx / l * half * kk;
      out.push([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny], [x0 + nx, y0 + ny]]);
    }
    curtainStrips.set(w, out); return out;
  }
  function circle(c, r, n = 40) {
    const k = 1 / (111320 * Math.cos(c[1] * Math.PI / 180)), kk = 1 / 110540, p = [];
    for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI; p.push([c[0] + Math.cos(a) * r * k, c[1] + Math.sin(a) * r * kk]); }
    return p;
  }

  /* ---------- layers ---------- */
  function layers(now) {
    const out = [];
    if (!active || !D.cols) return out;
    const night = api.mode() === "night", z = map.getZoom(), cv = colsVisible(), rk = ranking();
    if (grow < 1) grow = Math.min(1, (now - growT0) / 1100);
    const ease = 1 - Math.pow(1 - grow, 3);
    if (pinsOn && D.places) out.push(new ScatterplotLayer({ id: "wpins", data: D.places, getPosition: (d) => d.at, getRadius: z > 14 ? 6 : 4, radiusUnits: "pixels",
      getFillColor: (d) => PC[d.cat] || [140, 140, 140], stroked: true, getLineColor: [255, 255, 255, 220], lineWidthMinPixels: 1.2, pickable: true,
      parameters: { depthTest: false }, shadowEnabled: false, updateTriggers: { getRadius: z > 14 } }));
    if (cv) {
      const H = (w) => { const v = value(w); return v == null ? 25 : 60 + 2300 * v / rk.max; };
      const C = (w) => { const v = value(w); let c = v == null ? [120, 128, 140] : ramp(v / rk.max);
        if (spot && !spot.has(w)) c = c.map((x) => x * 0.55 + 40); return [...c, 245]; };
      out.push(new SolidPolygonLayer({ id: "wcols", data: D.cols, getPolygon: (d) => d.poly, extruded: true, getElevation: (d) => H(d.w), elevationScale: ease,
        getFillColor: (d) => C(d.w), pickable: true, autoHighlight: true, highlightColor: [255, 255, 255, 90], shadowEnabled: false,
        material: { ambient: .45, diffuse: .7, shininess: 40, specularColor: [70, 70, 70] }, updateTriggers: { getElevation: rk.key, getFillColor: [rk.key, spot && [...spot].join()] } }));
      out.push(new PathLayer({ id: "wcol-tops", data: D.lines, getPath: (d) => d.path.map((c) => [c[0], c[1], H(d.w) * ease + 2]), getColor: night ? [10, 14, 24, 200] : [20, 24, 32, 150],
        getWidth: 1, widthUnits: "pixels", shadowEnabled: false, updateTriggers: { getPath: [rk.key, ease] } }));
      if (D.labels) out.push(new TextLayer({ id: "wcol-labels", data: D.labels, getPosition: (d) => [d.at[0], d.at[1], H(d.w) * ease + 40], getText: (d) => (L() === "bn" ? d.lb : d.l),
        getSize: z < 11.5 ? 10 : 12.5, sizeUnits: "pixels", getColor: [255, 255, 255], fontFamily: "Plus Jakarta Sans, Noto Sans Bengali, sans-serif", fontWeight: 700, characterSet: "auto",
        fontSettings: { sdf: true }, outlineWidth: 3, outlineColor: [10, 14, 22, 230], parameters: { depthTest: false }, shadowEnabled: false, updateTriggers: { getPosition: [rk.key, ease], getText: L() } }));
    } else {
      out.push(new PathLayer({ id: "wlines", data: D.lines, getPath: (d) => d.path, getColor: night ? [150, 175, 220, 120] : [60, 50, 40, 120], getWidth: 1.4, widthUnits: "pixels", shadowEnabled: false }));
      if (D.boroughs) out.push(new PathLayer({ id: "blines", data: D.boroughs, getPath: (d) => d, getColor: night ? [255, 213, 138, 150] : [150, 100, 30, 150], getWidth: 3, widthUnits: "pixels", shadowEnabled: false }));
      if (D.labels && z < 15.6) out.push(new TextLayer({ id: "wlabels", data: D.labels.filter((d) => !spot || spot.has(d.w) || z < 14), getPosition: (d) => d.at, getText: (d) => (L() === "bn" ? d.lb : d.l),
        getSize: (d) => (spot && spot.has(d.w) ? 22 : 13), sizeUnits: "pixels", getColor: (d) => (spot && spot.has(d.w) ? [255, 140, 90] : [255, 255, 255]), fontFamily: "Plus Jakarta Sans, Noto Sans Bengali, sans-serif",
        fontWeight: 700, characterSet: "auto", fontSettings: { sdf: true }, outlineWidth: 3, outlineColor: [10, 14, 22, 230], parameters: { depthTest: false }, shadowEnabled: false,
        updateTriggers: { getText: L(), getSize: spot && [...spot].join(), getColor: spot && [...spot].join() } }));
    }
    // focus: a light curtain on the boundary of each chosen ward, and a glowing line on the ground
    if (spot) for (const w of spot) {
      if (!D.byWard[w]) continue;
      const ls = D.lines.filter((d) => d.w === w);
      out.push(new PathLayer({ id: "wfocus-glow" + w, data: ls, getPath: (d) => d.path, getColor: [255, 106, 61, 70], getWidth: 14, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
      out.push(new PathLayer({ id: "wfocus" + w, data: ls, getPath: (d) => d.path, getColor: [255, 150, 100, 255], getWidth: 3, widthUnits: "pixels", capRounded: true, jointRounded: true, parameters: { depthTest: false }, shadowEnabled: false }));
      if (!cv) out.push(new SolidPolygonLayer({ id: "wcurtain" + w, data: curtain(w), getPolygon: (d) => d, extruded: true, getElevation: 70, getFillColor: [255, 110, 60, 46],
        shadowEnabled: false, material: false, parameters: { depthMask: false } }));
    }
    // a searched place: a beam of light and rings that sweep outward across the streets
    if (point) {
      const s = ((now - pointT0) / 1000) % 2.4 / 2.4;
      out.push(new SolidPolygonLayer({ id: "beam", data: [circle(point, 2.2, 16)], getPolygon: (d) => d, extruded: true, getElevation: 420, getFillColor: [255, 140, 80, 150], shadowEnabled: false, material: false, parameters: { depthMask: false } }));
      out.push(new SolidPolygonLayer({ id: "beam-halo", data: [circle(point, 7, 20)], getPolygon: (d) => d, extruded: true, getElevation: 300, getFillColor: [255, 140, 80, 45], shadowEnabled: false, material: false, parameters: { depthMask: false } }));
      for (const ph of [0, 0.5]) {
        const f = (s + ph) % 1;
        out.push(new ScatterplotLayer({ id: "ring" + ph, data: [point], getPosition: (d) => d, getRadius: 10 + 230 * f, radiusUnits: "meters", stroked: true, filled: false,
          getLineColor: [255, 140, 80, Math.round(230 * (1 - f))], lineWidthMinPixels: 2.5, updateTriggers: { getRadius: f, getLineColor: f }, parameters: { depthTest: false }, shadowEnabled: false }));
      }
      out.push(new ScatterplotLayer({ id: "pin", data: [point], getPosition: (d) => d, getRadius: 7, radiusUnits: "pixels", getFillColor: [255, 255, 255], stroked: true, getLineColor: [255, 106, 61], lineWidthMinPixels: 3, parameters: { depthTest: false }, shadowEnabled: false }));
    }
    return out;
  }
  const PC = { Education: [93, 120, 230], Health: [235, 87, 70], Safety: [240, 240, 240], Civic: [214, 170, 80], Market: [245, 190, 60], Park: [70, 190, 120] };
  let pinsOn = store.get("bt-wpins") === "1";
  const animating = () => active && (!!point && performance.now() - pointT0 < 14000 || grow < 1);

  /* ---------- focus ---------- */
  function setHash(w) {
    const parts = location.hash.slice(1).split("&").filter((p) => p && !p.startsWith("ward="));
    if (w != null) parts.push("ward=" + w);
    history.replaceState(null, "", parts.length ? "#" + parts.join("&") : location.pathname + location.search);
  }
  function fly(b, opts = {}) {
    const wide = innerWidth > 860;
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: wide ? { left: 430, right: 90, top: 100, bottom: 90 } : { left: 24, right: 24, top: 120, bottom: innerHeight * .5 },
      pitch: 58, bearing: map.getBearing(), maxZoom: opts.maxZoom || 15.3, duration: 1600, essential: true });
  }
  function open(w, opts = {}) {
    w = norm(+w);
    return load().then(() => {
      if (!D.byWard[w]) return;
      api.setModule("wards");
      sel = w; many = null; spot = new Set([w]); showTab("ward");
      if (!opts.keepPoint) { point = null; pointInfo = null; }
      setHash(w); card();
      if (opts.fly !== false) api.mapReady.then(() => fly(D.bbox[w]));
      api.draw(); api.kick();
    });
  }
  function openMany(ws, title, type) {
    load().then(() => {
      api.setModule("wards");
      many = { ws: ws.map(norm).filter((w, i, a) => a.indexOf(w) === i), title, type }; sel = null; point = null; pointInfo = null;
      spot = new Set(many.ws); setHash(null); card();
      let b = [180, 90, -180, -90]; for (const w of many.ws) { const x = D.bbox[w]; if (x) b = [Math.min(b[0], x[0]), Math.min(b[1], x[1]), Math.max(b[2], x[2]), Math.max(b[3], x[3])]; }
      api.mapReady.then(() => fly(b)); api.draw();
    });
  }
  function clear() { sel = null; many = null; spot = null; point = null; pointInfo = null; setHash(null); card(); api.draw(); }
  function wardAt(pt) {
    if (!D.geo) return null;
    const inR = (r) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
    const f = D.geo.features.find((f) => polys(f.geometry).some((p) => inR(p[0]) && !p.slice(1).some(inR)));
    return f ? f.properties.ward : null;
  }
  function goPoint(pt, title, sub, fly = true, tapped = false) {
    load().then(() => {
      const w = wardAt(pt);
      point = pt; pointT0 = performance.now(); pointInfo = { title, sub, w, tapped };
      if (w != null) { api.setModule("wards"); sel = w; many = null; spot = new Set([w]); setHash(w); }
      else { api.setModule("wards"); sel = null; many = null; spot = null; api.toast(`${title}: ${t("outside")}`); }
      card();
      if (fly) map.flyTo({ center: pt, zoom: 16.6, pitch: 62, bearing: map.getBearing(), duration: 2600, essential: true,
        padding: innerWidth > 860 ? { left: 400, right: 0, top: 0, bottom: 0 } : { left: 0, right: 0, top: 0, bottom: innerHeight * .45 } });
      api.draw(); api.kick();
    });
  }
  // the nearest mapped building to the searched point, then a fire engine is sent to it
  function sendHere() {
    if (!point) return;
    api.toast(t("sending"));
    let tries = 0;
    const attempt = () => {
      const k = 111320 * Math.cos(22.55 * Math.PI / 180), O = api.O; let best = null, bd = 120;
      for (const c of api.chunks()) {
        if (!c) continue;
        for (let i = 0; i < c.n; i++) {
          const s0 = c.starts[i], s1 = c.starts[i + 1] - 1; let x = 0, y = 0;
          for (let q = s0; q < s1; q++) { x += c.pos[2 * q]; y += c.pos[2 * q + 1]; }
          x = x / Math.max(1, s1 - s0) + O[0]; y = y / Math.max(1, s1 - s0) + O[1];
          const d = Math.hypot((x - point[0]) * k, (y - point[1]) * 110540); if (d < bd) { bd = d; best = [c, i]; }
        }
      }
      if (best) { api.toast(null); api.setModule("fire"); api.dispatch(best[0], best[1]); return; }
      if (++tries < 12) setTimeout(attempt, 700); else api.toast(t("noBld"));
    };
    attempt();
  }

  /* ---------- panel ---------- */
  const panel = () => $("#wcard");
  function legend() {
    const el = $("#wlegend"); if (!el) return;
    const rk = ranking(), s = RAMP[metric];
    const vn = api.vlabel(api.vehicle()), head = metric === "reach" ? t("lgReach")(L() === "en" ? vn.toLowerCase() : vn) : metric === "density" ? t("lgDens") : t("lgPop");
    el.innerHTML = `<div class="wl-head">${esc(head)}</div><div class="wl-ramp" style="background:linear-gradient(90deg,${s.map(([p, c]) => `rgb(${c}) ${p * 100}%`).join(",")})"></div>
      <div class="wl-ends"><span>${metric === "reach" ? num("0%") : num(0)}</span><span>${fmtVal(rk.max)}</span></div><p class="wl-none">${esc(t("lgNone"))}</p>`;
  }
  function sync() {
    document.querySelectorAll("#wmetric button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === metric));
    $("#wcols").classList.toggle("on", colsOn); $("#wcols").setAttribute("aria-pressed", colsOn);
    document.querySelectorAll("[data-wt]").forEach((el) => (/^(n209|tracerNote)$/.test(el.dataset.wt) ? (el.innerHTML = t(el.dataset.wt)) : (el.textContent = t(el.dataset.wt))));
    if ($("#q209")) $("#q209").placeholder = t("q209ph");
    $("#wpins").classList.toggle("on", pinsOn); $("#wpins").setAttribute("aria-pressed", pinsOn);
    aboutData();
    $("#q").placeholder = t("ph");
    legend();
  }
  function areaName(w) {
    const i = D.info && D.info[String(w)]; if (!i || !i.neighbourhoods) return "";
    return i.neighbourhoods.split(/[,;(]/)[0].trim();
  }
  function list() {
    const rk = ranking(), max = rk.max || 1;
    return `<p class="muted">${esc(t("lead"))}</p>
      <table class="wrank"><thead><tr><th>${t("rank")}</th><th>${t("ward")}</th><th>${t("area")}</th><th class="n">${t("value")}</th></tr></thead><tbody>
      ${rk.list.map(([w, v], i) => `<tr data-w="${w}"><td>${num(i + 1)}</td><td><b>${label(w)}</b></td><td>${esc(areaName(w))}</td>
        <td class="n"><span class="wbar"><i style="width:${(v / max * 100).toFixed(1)}%;background:rgb(${ramp(v / max)})"></i></span>${fmtVal(v)}</td></tr>`).join("")}
      </tbody></table><p class="src">${esc(t("src"))}</p>`;
  }
  function fireBlock(w) {
    const r = D.fire.wards[String(w)]; if (!r) return "";
    const meta = D.fire.meta, cur = api.vehicle();
    const rows = VEHS.filter((v) => r[v]).map((v) => {
      const [long, beyond, drive, lanes] = r[v], sh = (long + beyond) / r.buildings * 100;
      return `<tr data-v="${v}" class="${v === cur ? "on" : ""}"><td>${esc(api.vlabel(v))}</td><td class="n"><span class="wbar sm"><i style="width:${Math.min(100, sh * 2.5).toFixed(1)}%;background:rgb(${ramp2(sh)})"></i></span>${num(sh.toFixed(1))}%</td>
        <td class="n">${fmt(beyond)}</td><td class="n">${fmt(lanes)}</td><td class="n">${num(drive)} ${t("min")}</td></tr>`;
    }).join("");
    return `<h3>${t("fire")}${r.rank ? ` <em class="rank">${t("rankOf")(num(r.rank), num(meta.ranked))}</em>` : ""}</h3>
      <table class="wfire"><thead><tr>${t("fHead").map((h, i) => `<th class="${i ? "n" : ""}">${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
      <div class="wstats">
        <div><b>${r.water_m != null ? fmt(r.water_m) + " m" : "—"}</b><span>${t("water")}</span></div>
        <div><b>${num(r.green_ha)} ha</b><span>${t("green")}</span></div>
        <div><b>${num(r.water_ha)} ha</b><span>${t("wateronly")}</span></div>
      </div>
      <p class="small">${t("bld")(fmt(r.buildings), fmt(r.per_km2), fmt(r.machine || 0), fmt(r.heights), fmt(r.sat_heights || 0))}</p>
      ${r.streets_thin ? `<div class="notice">${t("fThin")}</div>` : r.buildings < meta.min_buildings_for_rank ? `<div class="notice">${t("fSparse")}</div>` : r.rank ? `<p class="muted small">${t("fRankNote")(num(meta.ranked))}</p>` : ""}`;
  }
  const ramp2 = (sh) => { const m = metric; metric = "reach"; const c = ramp(sh / 30); metric = m; return c; };
  function card() {
    const el = panel(); if (!el || !D.geo) return;
    if (many) {
      el.innerHTML = `<button class="wback">← ${t("back")}</button><p class="eyebrow2">${esc(t("types")[many.type] || "")}</p><h3 class="wbig">${esc(many.title)}</h3>
        <p class="small">${esc(t("through")[many.type] || "")}:</p><div class="wchips">${many.ws.map((w) => `<button class="wchip" data-w="${w}">${label(w)}</button>`).join("")}</div>
        <p class="muted small">${t("tapWard")}</p>`;
    } else if (sel == null) {
      el.innerHTML = list();
    } else {
      const w = sel, p = D.byWard[w].properties, ids = p.joka ? ["142", "143", "144"] : [String(w)];
      const infos = ids.map((i) => D.info[i]).filter(Boolean), uniq = (k) => [...new Set(infos.map((x) => x[k]).filter(Boolean))].join("; ");
      const kv = (k) => (uniq(k) ? `<div class="kv"><span>${t(k)}</span><b>${esc(uniq(k))}</b></div>` : "");
      const rk = (k) => (ranks[k] && ranks[k].of.has(w) ? `<em class="rank">${t("rankOf")(num(ranks[k].of.get(w)), num(ranks[k].n))}</em>` : "");
      const pl = D.places ? D.places.filter((x) => norm(x.ward) === w) : null, cnt = (c) => (pl ? num(pl.filter((x) => x.cat === c).length) : "…");
      const wiki = (n) => `https://en.wikipedia.org/wiki/Ward_No._${n},_Kolkata_Municipal_Corporation`;
      el.innerHTML = `<button class="wback">← ${t("back")}</button>
        ${pointInfo ? `<div class="wsearched"><span>${pointInfo.tapped ? t("tapped") : t("searched")}</span><b>${esc(pointInfo.title)}</b>${pointInfo.sub ? `<small>${esc(pointInfo.sub)}</small>` : ""}<button class="btn on wsend">${t("send")}</button></div>` : ""}
        <div class="whead"><div class="wno"><b>${label(w)}</b><span>${t("ward")}</span></div>
          <div class="wmeta"><span class="chip2">${t("borough")} ${p.borough}</span><span class="chip2">${num(p.area_km2)} km²</span><div class="warea">${esc(areaName(w))}</div></div></div>
        <div class="wact"><button class="btn wwalk">${t("walk")}</button><button class="btn worbit">${t("orbit")}</button><button class="btn wreach">${t("reach")}</button><button class="btn wlink2">${t("share")}</button><button class="btn wprint">${t("print")}</button></div>
        ${p.joka ? `<div class="notice">${t("joka")}</div>` : ""}
        ${fireBlock(w)}
        ${p.pop ? `<h3>${t("census")}</h3><div class="wstats">
          <div><b>${fmt(p.pop)}</b><span>${t("pop")}</span>${rk("pop")}</div>
          <div><b>${fmt(p.density)}</b><span>${t("pop")} ${t("dens")}</span>${rk("density")}</div>
          <div><b>${p.literacy ? num(p.literacy) + "%" : "—"}</b><span>${t("lit")}</span>${rk("literacy")}</div></div>
          ${p.sexratio ? `<p class="small">${num(p.sexratio)} ${t("sex")}</p>` : ""}` : ""}
        <p class="muted small">${t("censusNote")}</p>
        ${infos.length ? `<div class="civic">${kv("neighbourhoods")}${kv("assembly")}${kv("loksabha")}${kv("police")}</div>
          ${!p.joka && uniq("bounds") ? `<details class="wbounds"><summary>${t("bounds")}</summary><p class="small">${esc(uniq("bounds"))}</p></details>` : ""}` : ""}
        ${(nbrs[w] || []).length ? `<h3>${t("nbrs")}</h3><div class="wchips">${nbrs[w].map((x) => `<button class="wchip" data-w="${x}">${label(x)}</button>`).join("")}</div>` : ""}
        <h3>${t("places")}</h3><div class="wstats">
          <div><b>${cnt("Education")}</b><span>${t("edu")}</span></div><div><b>${cnt("Health")}</b><span>${t("health")}</span></div>
          <div><b>${cnt("Park")}</b><span>${t("parks")}</span></div><div><b>${cnt("Safety")}</b><span>${t("safety")}</span></div></div>
        <p class="muted small">${t("placesNote")}</p>
        <div class="wact">${(p.joka ? [142, 143, 144] : [w]).map((n) => `<a class="btn" target="_blank" rel="noopener" href="${wiki(n)}">${t("wiki")}${p.joka ? " " + num(n) : ""}</a>`).join("")}</div>
        <p class="src">${esc(t("src"))}</p>`;
    }
    el.scrollTop = 0;
  }
  // one listener for everything in the card
  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest("#wcard *"); if (!el) return;
    const row = e.target.closest("tr[data-w], .wchip"); if (row) return open(+row.dataset.w);
    const vr = e.target.closest("tr[data-v]"); if (vr) return api.setVehicle(vr.dataset.v);
    if (e.target.closest(".wback")) return clear();
    if (e.target.closest(".wsend")) return sendHere();
    if (e.target.closest(".wwalk") && sel != null) { const b = D.bbox[sel], c = D.labels.find((d) => d.w === sel); map.flyTo({ center: c ? c.at : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], zoom: 16.6, pitch: 66, duration: 2400, essential: true }); return; }
    if (e.target.closest(".worbit")) { api.orbit(); return; }
    if (e.target.closest(".wreach") && sel != null) { api.setModule("fire"); api.setLens("risk"); fly(D.bbox[sel], { maxZoom: 16 }); return; }
    if (e.target.closest(".wlink2")) { const u = location.origin + location.pathname + "#ward=" + sel;
      if (navigator.share && matchMedia("(pointer: coarse)").matches) { navigator.share({ title: `${t("ward")} ${label(sel)} · Mohanagar`, url: u }).catch(() => {}); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => api.toast(t("copied")), () => prompt("", u)); }
    if (e.target.closest(".wprint") && sel != null) printSheet(sel);
  });

  /* ---------- search: ward numbers, the local index of areas, roads, constituencies and police stations, then places and PINs online ---------- */
  const q = $("#q"), sug = $("#suggest");
  let items = [], act = -1, timer, seq = 0, lastLocal = [], busy = false;
  const BN = /[ঀ-৿]/;
  const normQ = (v) => v.toLowerCase().replace(/[০-৯]/g, (d) => BD.indexOf(d)).replace(/[^a-z0-9ঀ-৿ .,-]+/g, " ").replace(/\s+/g, " ").trim();
  const tri = (s) => { const g = new Set(), x = `  ${s} `; for (let i = 0; i < x.length - 2; i++) g.add(x.slice(i, i + 3)); return g; };
  const sim = (a, b) => { const A = tri(a), B = tri(b); let n = 0; A.forEach((g) => B.has(g) && n++); return 2 * n / (A.size + B.size); };
  const BV = { "অ": "a", "আ": "a", "ই": "i", "ঈ": "i", "উ": "u", "ঊ": "u", "ঋ": "ri", "এ": "e", "ঐ": "oi", "ও": "o", "ঔ": "ou" };
  const BS = { "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri", "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ou" };
  const BC = { "ক": "k", "খ": "kh", "গ": "g", "ঘ": "gh", "ঙ": "ng", "চ": "ch", "ছ": "chh", "জ": "j", "ঝ": "jh", "ঞ": "n", "ট": "t", "ঠ": "th", "ড": "d", "ঢ": "dh", "ণ": "n",
    "ত": "t", "থ": "th", "দ": "d", "ধ": "dh", "ন": "n", "প": "p", "ফ": "ph", "ব": "b", "ভ": "bh", "ম": "m", "য": "j", "র": "r", "ল": "l", "শ": "sh", "ষ": "sh", "স": "s", "হ": "h",
    "ড়": "r", "ঢ়": "rh", "য়": "y", "ৎ": "t", "ং": "ng", "ঃ": "h", "ঁ": "n" };
  function translit(str) {
    let out = ""; const cs = [...str.normalize("NFC").replace(/ড়/g, "ড়").replace(/ঢ়/g, "ঢ়").replace(/য়/g, "য়")];
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i], nx = cs[i + 1];
      if (BV[c]) out += BV[c]; else if (BS[c]) out += BS[c];
      else if (cs[i - 1] === "্" && (c === "য" || c === "ব")) { /* ya-phala, ba-phala */ }
      else if (BC[c]) { out += BC[c]; if (!"ংঃঁৎ".includes(c) && nx !== "্" && !BS[nx] && nx && !/[\s,.-]/.test(nx)) out += "o"; }
      else if (c !== "্") out += c;
    }
    return out;
  }
  function phon(s) {
    s = (BN.test(s) ? translit(s) : s).toLowerCase();
    return s.replace(/ph/g, "f").replace(/[vw]/g, "b").replace(/q/g, "k").replace(/x/g, "ks").replace(/z/g, "j").replace(/c(?=[eiy])/g, "s").replace(/ch+/g, "c").replace(/c/g, "k")
      .replace(/sh/g, "s").replace(/([bdgjkpt])h/g, "$1").replace(/ge\b/g, "j").replace(/[^a-z ]/g, "").replace(/[aeiouy]+/g, "a").replace(/(.)\1+/g, "$1").trim();
  }
  const INTENT = [[/\b(police|thana|ps|police station)\b|থানা/g, "police", 30], [/\b(assembly|vidhan ?sabha|constituency|ac)\b|বিধানসভা/g, "assembly", 25],
                  [/\b(lok ?sabha|parliament)\b|লোকসভা/g, "loksabha", 25], [/\b(road|rd|street|st|lane|sarani|avenue)\b/g, "road", 8]];
  const BOOST = { area: 7, assembly: 5, loksabha: 5, road: 3, police: 2 };
  const wardList = (ws) => ws.slice(0, 10).map(label).join(", ") + (ws.length > 10 ? ` … (${num(ws.length)})` : "");
  function localSearch(v) {
    let qq = normQ(v), want = null, wb = 0;
    for (const [re, type, bo] of INTENT) if (qq.match(re)) { want = type; wb = bo; if (type !== "road") qq = qq.replace(re, " ").replace(/\s+/g, " ").trim(); break; }
    if (qq.length < 2) return [];
    const bengali = BN.test(qq), toks = qq.split(" "), pq = phon(qq), out = [];
    for (const e of D.search) {
      const [name, type, wards] = e, n = name.toLowerCase(); let sc = 0;
      if (!bengali) { if (n === qq) sc = 100; else if (n.startsWith(qq)) sc = 86; else if (n.includes(qq)) sc = 66; else if (toks.every((tk) => n.includes(tk))) sc = 56; }
      if (!sc && qq.length >= 3 && pq.length >= 3) {
        e.p = e.p || phon(n); if (e.p.length < 3) continue; e.k = e.k ?? e.p.replace(/a/g, "");
        const pk = pq.replace(/a/g, "");
        if (e.p === pq) sc = 82; else if (pk.length >= 3 && e.k === pk) sc = 78;
        else { const words = e.p.split(" "), k = pq.split(" ").length; let best = sim(pq, e.p);
          for (let i = 0; i + k <= words.length; i++) best = Math.max(best, sim(pq, words.slice(i, i + k).join(" ")));
          if (!bengali) best = Math.max(best, sim(qq, n)); if (best > .58) sc = 25 + best * 55; }
      }
      if (!sc) continue;
      sc += BOOST[type] - Math.min(5, n.length / 12) + (type === want ? wb : 0);
      out.push({ sc, title: name, type, wards, sub: `${t("types")[type]} · ${t("ward")} ${wardList(wards)}` });
    }
    return out.sort((a, b) => b.sc - a.sc).slice(0, 7);
  }
  function quick(v) {
    const raw = v.trim().replace(/[০-৯]/g, (d) => BD.indexOf(d)).replace(/^(ward|ওয়ার্ড)\s*(no\.?)?\s*/i, "");
    if (/^\d{1,3}$/.test(raw)) { const n = +raw;
      const nw = n >= 1 && n <= 209 ? [{ sc: 90, title: t("new209")(num(n)), sub: t("n209short"), new209: n, type: "new" }] : [];
      return n >= 1 && n <= 144 ? [{ sc: 100, title: `${t("ward")} ${num(n)}`, sub: n >= 142 ? t("jokaShown") : t("kmc"), ward: norm(n), type: "ward" }, ...nw] : nw.length ? nw : [{ title: t("wardRange") }]; }
    if (/^7\d{5}$/.test(raw)) return "pin";
    const m = raw.match(/^\s*(-?\d{1,3}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)\s*$/);
    if (m) { let a = +m[1], b = +m[2]; if (a > 80) [a, b] = [b, a]; return [{ sc: 100, title: `${a.toFixed(5)}, ${b.toFixed(5)}`, sub: t("types").coord, pt: [b, a], type: "coord" }]; }
    return null;
  }
  function render(arr, more) {
    items = arr.filter((x) => x.ward || x.wards || x.pt || x.new209); act = -1;
    let i = 0;
    sug.innerHTML = arr.map((x) => x.head ? `<li class="none head">${esc(x.head)}</li>` : (x.ward || x.wards || x.pt || x.new209) ? `<li role="option" data-i="${i++}"><b>${esc(x.title)}</b><small>${esc(x.sub || "")}</small></li>` : `<li class="none">${esc(x.title)}</li>`).join("")
      + (more ? `<li class="none busy">…</li>` : "");
    sug.hidden = !arr.length && !more;
  }
  async function places(v, pin) {
    const my = ++seq; busy = true;
    const qq = normQ(v);
    try {
      const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(v)}&limit=8&lang=en&lat=22.55&lon=88.36&bbox=88.1,22.3,88.6,22.8`;
      const r = await fetch(u).then((x) => { if (!x.ok) throw new Error(x.status); return x.json(); });
      if (my !== seq) return;
      const seen = new Set(lastLocal.map((x) => x.title.toLowerCase())), res = [];
      for (const f of r.features) {
        const pr = f.properties, c = f.geometry.coordinates, w = wardAt(c), name = pr.name || pr.street || v;
        if (seen.has(name.toLowerCase())) continue; seen.add(name.toLowerCase());
        if (pin && pr.postcode && !qq.startsWith(String(pr.postcode))) continue;
        const where = [pr.street && pr.name !== pr.street ? pr.street : "", pr.district || pr.locality || pr.city].filter(Boolean).join(" · ");
        const code = pr.postcode || qq.slice(0, 6), n = name.toLowerCase();
        const sc = pin ? 90 : n === qq ? 97 : n.startsWith(qq) ? 84 : n.includes(qq) ? 72 : sim(qq, n) > .5 ? 60 : 48;
        res.push({ sc: w != null ? sc : sc - 25, pt: c, type: w != null ? "place" : "outside", title: pin ? `PIN ${code}${name !== code ? " · " + name : ""}` : name,
          sub: [where, w != null ? `${t("ward")} ${label(w)}` : t("types").outside].filter(Boolean).join(" · ") });
      }
      busy = false;
      const all = [...lastLocal, ...res].sort((a, b) => b.sc - a.sc).slice(0, 10);
      render(all.length ? all : [{ title: t("noRes") }]);
    } catch { if (my === seq) { busy = false; render(lastLocal.length ? lastLocal : [{ title: t("searchDown") }]); } }
  }
  function run(v) {
    const qk = quick(v);
    if (qk === "pin") { lastLocal = []; render([], true); clearTimeout(timer); timer = setTimeout(() => places(v.trim() + " Kolkata", true), 150); return; }
    if (qk) { seq++; clearTimeout(timer); busy = false; return render(qk); }
    lastLocal = localSearch(v);
    const online = v.trim().length >= 3; render(lastLocal, online);
    if (online) { clearTimeout(timer); timer = setTimeout(() => places(v.trim()), 220); }
  }
  function remember(it) {
    try { const r = JSON.parse(store.get("bt-recent") || "[]").filter((x) => x.title !== it.title);
      r.unshift({ title: it.title, sub: it.sub, ward: it.ward, pt: it.pt, wards: it.wards, type: it.type, new209: it.new209 });
      store.set("bt-recent", JSON.stringify(r.slice(0, 6))); } catch {}
  }
  function showRecent() {
    let r = []; try { r = JSON.parse(store.get("bt-recent") || "[]"); } catch {}
    if (r.length && !q.value.trim()) render([{ head: t("recent") }, ...r]);
  }
  function pick(it) {
    seq++; clearTimeout(timer); busy = false; sug.hidden = true; q.blur(); remember(it);
    if (it.new209) { api.setModule("wards"); showTab("new"); $("#q209").value = String(it.new209); load().then(() => render209(String(it.new209))); return; }
    if (it.ward) return open(it.ward);
    if (it.wards) return it.wards.length === 1 ? open(it.wards[0]) : openMany(it.wards, it.title, it.type);
    goPoint(it.pt, it.title, it.sub);
  }
  sug.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pick(items[+li.dataset.i]); } });
  q.addEventListener("input", () => { const v = q.value; if (!v.trim()) { seq++; render([]); showRecent(); return; } load().then(() => run(v)); });
  q.addEventListener("focus", () => load().then(showRecent));
  q.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!items.length) return;
      act = (act + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      sug.querySelectorAll("li[data-i]").forEach((li) => li.setAttribute("aria-selected", +li.dataset.i === act)); }
    else if (e.key === "Enter") { e.preventDefault(); if (act >= 0) return pick(items[act]); if (items.length && (!busy || (items[0].sc || 0) >= 80)) pick(items[0]); }
    else if (e.key === "Escape") { sug.hidden = true; q.blur(); }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) sug.hidden = true; });

  /* ---------- the notified 209-ward schedule ---------- */
  const SIDES = ["north", "south", "east", "west"];
  const normT = (v) => v.toLowerCase().replace(/[^a-z0-9ঀ-৿ ]+/g, " ").replace(/\s+/g, " ").trim();
  function hl(text, needle) {
    if (!needle) return esc(text);
    const re = new RegExp(needle.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^a-z0-9]+"), "i");
    const m = text.match(re);
    return m ? esc(text.slice(0, m.index)) + "<mark>" + esc(m[0]) + "</mark>" + esc(text.slice(m.index + m[0].length)) : esc(text);
  }
  function render209(v) {
    const out = $("#r209"); if (!out || !D.s209) return;
    const n = normT(String(v).replace(/[০-৯]/g, (d) => BD.indexOf(d)));
    if (!n) { out.innerHTML = ""; return; }
    const isNum = /^\d{1,3}$/.test(n);
    const hits = Object.entries(D.s209).filter(([w, s]) => isNum ? w === String(+n) : SIDES.some((k) => s[k] && normT(s[k]).includes(n))).slice(0, 40);
    out.innerHTML = hits.length ? hits.map(([w, s]) => `<div class="res"><h4>${t("newWard")} ${num(w)}</h4><dl>${SIDES.map((k) => `<dt>${t("side")[k]}</dt><dd>${hl(s[k] || "—", isNum ? "" : n)}</dd>`).join("")}</dl></div>`).join("")
      + (hits.length === 40 ? `<p class="muted small">${t("first40")}</p>` : "")
      : `<p class="muted">${esc(t("none209")(v))}</p>`;
  }
  function showTab(name) {
    document.querySelectorAll("#wtabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.wtab === name));
    ["ward", "new", "data"].forEach((k) => { const el = $("#wtab-" + k); if (el) el.hidden = k !== name; });
  }
  /* ---------- about & downloads (the Kolkata Ward Map's data, now part of Mohanagar) ---------- */
  function aboutData() {
    const el = $("#wtab-data"); if (!el) return;
    const dl = [["wards144.geojson", "Wards (GeoJSON)", "ওয়ার্ড (GeoJSON)"], ["boroughs.geojson", "Boroughs (GeoJSON)", "বরো (GeoJSON)"], ["wards144.csv", "Ward list with Census figures (CSV)", "জনগণনা-সহ ওয়ার্ড তালিকা (CSV)"],
      ["schedule209.json", "209-ward schedule (JSON)", "২০৯ ওয়ার্ডের তালিকা (JSON)"], ["firereach.csv", "Fire Reach by ward (CSV)", "ওয়ার্ড অনুযায়ী দমকলের নাগাল (CSV)"], ["firereach.json", "Fire Reach by ward (JSON)", "ওয়ার্ড অনুযায়ী দমকলের নাগাল (JSON)"]];
    const bn = L() === "bn";
    el.innerHTML = (bn ? `<p><b>একটি স্বাধীন, সর্বজনীন মানচিত্র।</b> এটি কলকাতা পুরসভা বা রাজ্য নির্বাচন কমিশনের সরকারি সাইট নয়। আইনি যে কোনও বিষয়ে পুরসভার নিজস্ব নথিই চূড়ান্ত।</p>
      <h3>তথ্যসূত্র</h3><ul class="dlist">
      <li><b>১–১৪১ নম্বর ওয়ার্ড:</b> ডেটামিট মিউনিসিপ্যাল স্প্যাশিয়াল ডেটা (CC BY-SA 2.5 IN), পাশের ওয়ার্ডের সীমানা হুবহু মেলানো, কোনও ফাঁক বা ওভারল্যাপ নেই।</li>
      <li><b>১৪২–১৪৪ (জোকা):</b> আলাদা সীমানার উন্মুক্ত মানচিত্র নেই, তাই একসঙ্গে দেখানো।</li>
      <li><b>জনসংখ্যা, ঘনত্ব, সাক্ষরতা:</b> ভারতের জনগণনা ২০১১, প্রতিটি ওয়ার্ডের উইকিপিডিয়া পাতায় উদ্ধৃত; ১৪১টি ওয়ার্ডের যোগফল সরকারি মোট ৪৪,৯৬,৬৯৪-এর সঙ্গে মেলে।</li>
      <li><b>পাড়া, নির্বাচনী কেন্দ্র, থানা, সীমানা:</b> প্রতিটি ওয়ার্ডের উইকিপিডিয়া পাতা।</li>
      <li><b>রাস্তা, বাড়ি ও জনপরিষেবা:</b> © ওপেনস্ট্রিটম্যাপ অবদানকারীরা (ODbL); যন্ত্রে আঁকা বাড়ি Google Open Buildings ও Microsoft Building Footprints থেকে।</li>
      <li><b>২০৯ ওয়ার্ডের তালিকা:</b> ১১ সেপ্টেম্বর ২০২৬-এর রাজ্য সরকারের বিজ্ঞপ্তির পাঠ।</li></ul><h3>ডাউনলোড</h3>`
      : `<p><b>An independent public map.</b> Not an official site of the Kolkata Municipal Corporation or the State Election Commission. For anything legal, the Corporation's own records decide.</p>
      <h3>Data</h3><ul class="dlist">
      <li><b>Wards 1–141:</b> DataMeet Municipal Spatial Data (CC BY-SA 2.5 IN), rebuilt so that neighbouring wards share exactly the same edge, with no gaps or overlaps.</li>
      <li><b>Wards 142–144 (Joka):</b> no open map of their separate lines exists, so they are shown together.</li>
      <li><b>Population, density, literacy:</b> Census of India 2011, as cited on each ward's Wikipedia page; the 141 wards add up exactly to the official city total of 4,496,694.</li>
      <li><b>Neighbourhoods, constituencies, police stations, boundaries:</b> each ward's Wikipedia page.</li>
      <li><b>Streets, buildings, public places:</b> © OpenStreetMap contributors (ODbL); machine-traced buildings from Google Open Buildings (CC BY 4.0) and Microsoft Building Footprints (CDLA Permissive 2.0).</li>
      <li><b>209-ward schedule:</b> text of the State's notification of 11 September 2026.</li></ul><h3>Download</h3>`)
      + `<p class="dl">${dl.map(([f, en, b]) => `<a class="btn" href="data/${f}" download>${bn ? b : en}</a>`).join("")}</p>`
      + `<p class="muted small">${bn ? "কলকাতা ওয়ার্ড ম্যাপ এখন মহানগরের অংশ। ওপেন সোর্স।" : "The Kolkata Ward Map is now part of Mohanagar. Open source."}</p>`;
  }
  /* ---------- printable ward sheet: the ward's outline drawn from its own lines, with its neighbours ---------- */
  function printSheet(w) {
    const win = window.open("", "_blank"); if (!win) return api.toast(t("popups"));
    const f = D.byWard[w], p = f.properties, ids = p.joka ? ["142", "143", "144"] : [String(w)];
    const inf = ids.map((i) => D.info[i]).filter(Boolean), u = (k) => [...new Set(inf.map((x) => x[k]).filter(Boolean))].join("; ");
    const b0 = D.bbox[w], pad = Math.max(b0[2] - b0[0], b0[3] - b0[1]) * 0.35, b = [b0[0] - pad, b0[1] - pad, b0[2] + pad, b0[3] + pad];
    const kx = Math.cos(22.55 * Math.PI / 180), Wd = 680, Hd = Math.round(Wd * (b[3] - b[1]) / ((b[2] - b[0]) * kx));
    const P = (c) => `${((c[0] - b[0]) / (b[2] - b[0]) * Wd).toFixed(1)},${((b[3] - c[1]) / (b[3] - b[1]) * Hd).toFixed(1)}`;
    const path = (g) => rings(g).map((r) => "M" + r.map(P).join("L") + "Z").join("");
    const near = D.geo.features.filter((g) => { const x = D.bbox[g.properties.ward]; return g.properties.ward !== w && x[2] > b[0] && x[0] < b[2] && x[3] > b[1] && x[1] < b[3]; });
    const svg = `<svg viewBox="0 0 ${Wd} ${Hd}" xmlns="http://www.w3.org/2000/svg">${near.map((g) => `<path d="${path(g.geometry)}" fill="#f4efe6" stroke="#bda98a" stroke-width="1"/>`).join("")}
      <path d="${path(f.geometry)}" fill="#ffd9cc" stroke="#b5401f" stroke-width="3"/>
      ${near.map((g) => { const c = D.labels.find((d) => d.w === g.properties.ward); return c ? `<text x="${P(c.at).split(",")[0]}" y="${P(c.at).split(",")[1]}" font-size="13" fill="#8a7660" text-anchor="middle">${label(g.properties.ward)}</text>` : ""; }).join("")}</svg>`;
    const r = D.fire && D.fire.wards[String(w)], v = api.vehicle();
    const rows = [[t("borough"), p.borough], [t("area"), `${p.area_km2} km²`], ...["neighbourhoods", "assembly", "loksabha", "police"].filter((k) => u(k)).map((k) => [t(k), u(k)]),
      ...(p.pop ? [[`${t("census")}: ${t("pop")}`, Number(p.pop).toLocaleString("en-IN")], [`${t("pop")} ${t("dens")}`, Number(p.density).toLocaleString("en-IN")], [t("lit"), p.literacy ? p.literacy + "%" : "—"]] : []),
      ...(r && r[v] ? [[t("fSheet")(api.vlabel(v)), t("fSheetRow")(Number(r[v][0]).toLocaleString("en-IN"), Number(r[v][1]).toLocaleString("en-IN"), r[v][2], r[v][3])], [t("water"), r.water_m != null ? r.water_m + " m" : "—"]] : []),
      ...((nbrs[w] || []).length ? [[t("nbrs"), nbrs[w].map(label).join(", ")]] : [])];
    win.document.write(`<!doctype html><html lang="${L()}"><head><meta charset="utf-8"><title>${t("ward")} ${label(w)} · Mohanagar</title>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&family=Noto+Sans+Bengali:wght@400;600&display=swap">
      <style>@page{size:A4;margin:14mm}body{font:11pt/1.45 system-ui,"Noto Sans Bengali",sans-serif;color:#1d1a17;margin:0}
      .bar{height:5px;background:linear-gradient(90deg,#ff6a3d 0 60%,#ffb547 60% 75%,#2f5d4a 75%)}.k{display:flex;justify-content:space-between;font-size:8.5pt;letter-spacing:.14em;text-transform:uppercase;color:#6b655d;margin-top:8px}
      h1{font:700 38pt/1 "Plus Jakarta Sans","Noto Sans Bengali",sans-serif;color:#b5401f;margin:6px 0 2px}h1 small{font:600 14pt "Plus Jakarta Sans",sans-serif;color:#6b655d}
      svg{width:100%;height:auto;max-height:110mm;border:1px solid #e3d7c3;border-radius:6px;margin:8px 0;background:#fbf8f2}
      table{border-collapse:collapse;width:100%}td{border-bottom:1px dotted #cdb894;padding:5px 4px;vertical-align:top}td:first-child{color:#6b655d;width:38%}
      .f{font-size:8.5pt;color:#6b655d;margin-top:10px;border-top:1px solid #e3d7c3;padding-top:6px}</style></head><body>
      <div class="bar"></div><div class="k"><span>Mohanagar · ${esc(t("sheetTitle"))}</span><b>${esc(t("kmc"))}</b></div>
      <h1>${esc(label(w))} <small>${esc(t("ward"))}${areaName(w) ? " · " + esc(areaName(w)) : ""}</small></h1>${svg}
      <table>${rows.map(([a, c]) => `<tr><td>${esc(a)}</td><td>${esc(c)}</td></tr>`).join("")}</table>
      ${p.joka ? `<p>${esc(t("joka"))}</p>` : ""}
      <p class="f">${esc(location.origin + location.pathname)}#ward=${w} · ${new Date().toLocaleDateString("en-IN")}. ${esc(t("sheetFoot"))}</p>
      <script>window.onload=()=>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>setTimeout(()=>print(),300))<\/script></body></html>`);
    win.document.close();
  }

  /* ---------- controls ---------- */
  document.querySelectorAll("#wtabs button").forEach((b) => (b.onclick = () => { showTab(b.dataset.wtab); if (b.dataset.wtab !== "ward") load(); }));
  $("#q209").addEventListener("input", () => load().then(() => render209($("#q209").value)));
  $("#wpins").onclick = () => { pinsOn = !pinsOn; store.set("bt-wpins", pinsOn ? "1" : "0"); load().then(() => { sync(); api.draw(); }); api.toast(t(pinsOn ? "pinsOn" : "pinsOff")); };
  $("#wloc").onclick = () => {
    if (!navigator.geolocation) return api.toast(t("noLoc"));
    api.toast(t("locating"));
    navigator.geolocation.getCurrentPosition((pos) => { const pt = [pos.coords.longitude, pos.coords.latitude];
      load().then(() => { if (wardAt(pt) != null) { showTab("ward"); goPoint(pt, t("you"), ""); } else { api.toast(t("youOutside")); map.flyTo({ center: pt, zoom: 13 }); } });
    }, () => api.toast(t("locFail")), { enableHighAccuracy: true, timeout: 12000 });
  };
  document.querySelectorAll("#wmetric button").forEach((b) => (b.onclick = () => { metric = b.dataset.v; store.set("bt-wmetric", metric); sync(); if (sel == null && !many) card(); api.draw(); }));
  $("#wcols").onclick = () => { colsOn = !colsOn; store.set("bt-wcols", colsOn ? "1" : "0"); if (colsOn) { grow = 0; growT0 = performance.now(); api.kick(); } sync(); api.draw(); };

  $("#q").placeholder = t("ph");                    // the search box is shared by both modules
  return {
    setGeo, load, layers, animating, open, wardAt, clear, goPoint,
    hideBuildings: () => colsVisible(),
    spot: () => (active ? spot : null),
    activate(on) { active = on; if (on) { load().then(() => { sync(); card(); }); grow = 0; growT0 = performance.now(); api.kick(); } },
    onLang() { $("#q").placeholder = t("ph"); if (!D.geo) return; sync(); card(); },
    onVehicle() { if (!D.fire) return; sync(); card(); },
    tooltip(info) {
      if (info.layer && info.layer.id === "wpins" && info.object) { const o = info.object; return `${o.name || (t("cat")[o.cat] || o.cat)}\n${t("cat")[o.cat] || o.cat} · ${t("ward")} ${label(norm(o.ward))}`; }
      if (!info.layer || info.layer.id !== "wcols" || !info.object) return null;
      const w = info.object.w, v = value(w), r = ranking().of.get(w);
      return `${t("tip")(label(w), fmtVal(v))}${r ? " · " + t("rankOf")(num(r), num(ranking().list.length)) : ""}${areaName(w) ? "\n" + areaName(w) : ""}`;
    },
  };
};
