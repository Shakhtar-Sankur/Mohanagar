// Route maps for the field-check sheet: node tools/field_maps.js  (needs Playwright with Chromium)
// Reads fieldcheck/points.csv, draws each route's numbered points over OpenFreeMap, writes fieldcheck/route_X.png.
const fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const FC = path.join(__dirname, "..", "fieldcheck");
const [head, ...lines] = fs.readFileSync(path.join(FC, "points.csv"), "utf8").trim().split("\n");
const cols = head.split(","), rows = lines.map((l) => { const v = l.match(/("[^"]*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, "").replace(/^"|"$/g, "")); return Object.fromEntries(cols.map((c, i) => [c, v[i]])); });
fs.writeFileSync(path.join(FC, "points.json"), JSON.stringify(rows));
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
  for (const r of [...new Set(rows.map((p) => p.id[0]))]) {
    const p = await b.newPage({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2 });
    await p.goto("file://" + path.join(__dirname, "field_maps.html") + "?r=" + r);
    await p.waitForFunction(() => document.title === "ready", null, { timeout: 90000 }); await p.waitForTimeout(1500);
    await p.screenshot({ path: path.join(FC, `route_${r}.png`) }); await p.close();
  }
  await b.close(); fs.unlinkSync(path.join(FC, "points.json"));
})();
