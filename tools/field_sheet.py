"""Printable field-check sheet (A4, English and Bengali) from fieldcheck/points.csv.

Needs the route maps fieldcheck/route_A.png, route_B.png, route_C.png (made by tools/field_maps.js). Writes
fieldcheck/sheet.html (self-contained) and, if Chromium is available, fieldcheck/Field-Check-Sheet.pdf.
The sheet never shows the model's widths, so whoever measures is not influenced by them.
"""
import base64, csv, glob, html, io, os, subprocess
import qrcode

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FC = os.path.join(ROOT, "fieldcheck")
rows = list(csv.DictReader(open(os.path.join(FC, "points.csv"))))
routes = {}
for r in rows: routes.setdefault(r["id"][0], []).append(r)
BN = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")
esc = html.escape


def png64(path): return base64.b64encode(open(path, "rb").read()).decode()


def qr64(text):
    q = qrcode.QRCode(border=1, box_size=6, error_correction=qrcode.constants.ERROR_CORRECT_M); q.add_data(text); q.make(fit=True)
    b = io.BytesIO(); q.make_image(fill_color="#1f1a17", back_color="white").save(b, format="PNG"); return base64.b64encode(b.getvalue()).decode()


CSS = """
@page{size:A4;margin:12mm 11mm}
*{box-sizing:border-box}
body{font:10pt/1.4 "Inter","Noto Sans Bengali",system-ui,sans-serif;color:#1f1a17;margin:0}
.bn{font-family:"Noto Sans Bengali",sans-serif;color:#5a4a3f}
h1{font:700 22pt/1.1 "Space Grotesk","Noto Sans Bengali",sans-serif;margin:0 0 2px}
h1 small{display:block;font:600 13pt "Noto Sans Bengali",sans-serif;color:#c2410c;margin-top:4px}
h2{font:700 14pt "Space Grotesk","Noto Sans Bengali",sans-serif;margin:0 0 4px}
h3{font:700 10.5pt "Space Grotesk",sans-serif;margin:12px 0 4px;color:#c2410c;letter-spacing:.04em;text-transform:uppercase}
.bar{height:5px;background:linear-gradient(90deg,#c2410c 0 70%,#e0a03c 70% 85%,#2f6f9f 85%);margin-bottom:10px;border-radius:3px}
.page{page-break-after:always}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:14px}
ol,ul{margin:4px 0 0 18px;padding:0} li{margin:3px 0}
.box{border:1px solid #e3d5c6;border-radius:8px;padding:8px 10px;background:#fbf7f2}
.warn{border-color:#e0a03c;background:#fff6e5}
table{border-collapse:collapse;width:100%;margin-top:6px}
th{font:600 8pt "Inter",sans-serif;text-align:left;color:#5a4a3f;border-bottom:1.5px solid #1f1a17;padding:4px 3px;vertical-align:bottom}
th .bn{display:block;font-weight:400}
td{border-bottom:1px solid #d8cbbd;padding:3px;vertical-align:middle;height:19mm}
td.id{font:700 13pt "Space Grotesk",sans-serif;color:#c2410c;width:13mm}
td.st{font-size:8.5pt;width:38mm} td.st small{display:block;color:#7a6a5f}
td.qr img{width:16mm;height:16mm;display:block}
td.in{border-left:1px dotted #d8cbbd;width:21mm}
td.in span{display:block;font-size:7pt;color:#9a8a7f;margin-top:9mm}
td.wide{width:auto}
.map{width:100%;border:1px solid #e3d5c6;border-radius:8px;display:block}
.meta{display:flex;justify-content:space-between;font-size:8pt;color:#7a6a5f;margin-top:6px}
.sig{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-top:8px;font-size:8.5pt}
.sig div{border-bottom:1px solid #1f1a17;padding-top:14px}
"""

intro = f"""
<section class="page">
  <div class="bar"></div>
  <h1>Lane width field check<small>গলির চওড়া মাপার কাজ</small></h1>
  <p>Mohanagar measures the clear width of every lane in Kolkata from the walls on the map. This check measures
  {len(rows)} real lanes with a tape, to find out how close the model is. <span class="bn">মহানগর মানচিত্রের দেওয়াল থেকে
  কলকাতার প্রতিটি গলির ফাঁকা চওড়া মাপে। মডেল কতটা ঠিক, তা জানতে এই কাজে {str(len(rows)).translate(BN)}টি আসল গলি ফিতে দিয়ে মাপা হবে।</span></p>
  <div class="cols">
    <div>
      <h3>Bring · সঙ্গে আনুন</h3>
      <ul>
        <li>A measuring tape, 10 m or longer <span class="bn">· অন্তত ১০ মিটারের মাপার ফিতে</span></li>
        <li>A phone with camera and maps <span class="bn">· ক্যামেরা ও ম্যাপ-সহ ফোন</span></li>
        <li>This sheet, a pen, and a partner <span class="bn">· এই শিট, কলম, আর একজন সঙ্গী</span></li>
      </ul>
      <h3>At each point · প্রতিটি জায়গায়</h3>
      <ol>
        <li>Scan the code to open the point on the map, and stand on it.
            <span class="bn">কোড স্ক্যান করে ম্যাপে জায়গাটি খুলুন, ঠিক সেখানে দাঁড়ান।</span></li>
        <li><b>Wall to wall:</b> measure straight across the lane, at right angles to it, at about waist height, from
            the building wall on one side to the building wall on the other.
            <span class="bn"><b>দেওয়াল থেকে দেওয়াল:</b> গলির আড়াআড়ি সোজা, কোমরের উচ্চতায়, এক পাশের বাড়ির দেওয়াল থেকে অন্য পাশের দেওয়াল পর্যন্ত মাপুন।</span></li>
        <li><b>Usable width:</b> the narrowest free gap at that spot, past stalls, steps (rowak), parked bikes or
            anything else in the way. <span class="bn"><b>ব্যবহারযোগ্য চওড়া:</b> সেই জায়গায় দোকান, রোয়াক, দাঁড়িয়ে থাকা বাইক বা অন্য কিছু পেরিয়ে সবচেয়ে সরু ফাঁকা অংশ।</span></li>
        <li>Write both in metres to the nearest 5 cm (for example 2.45), the time, and take one photo looking along
            the lane. <span class="bn">দুটোই মিটারে, ৫ সেমি পর্যন্ত লিখুন (যেমন ২.৪৫), সময় লিখুন, আর গলি বরাবর একটি ছবি তুলুন।</span></li>
        <li>If the point is not a lane (a courtyard, a closed gate, a building), write what is there and move on.
            <span class="bn">জায়গাটি গলি না হলে (উঠোন, বন্ধ গেট, বাড়ি) সেখানে কী আছে লিখে পরের জায়গায় যান।</span></li>
      </ol>
    </div>
    <div>
      <h3>Safety and courtesy · নিরাপত্তা ও সৌজন্য</h3>
      <div class="box warn"><ul>
        <li>Daylight only, always in pairs. Never stand in moving traffic.
            <span class="bn">শুধু দিনের আলোয়, সবসময় দু'জনে। চলন্ত গাড়ির মধ্যে দাঁড়াবেন না।</span></li>
        <li>Stay on the public lane; do not enter homes, shops or gates.
            <span class="bn">সর্বজনীন গলিতেই থাকুন; বাড়ি, দোকান বা গেটের ভিতরে ঢুকবেন না।</span></li>
        <li>If someone asks, explain politely: an independent project measuring lane widths for fire safety. If anyone
            objects, skip that point. <span class="bn">কেউ জিজ্ঞেস করলে নম্রভাবে বলুন: অগ্নিনিরাপত্তার জন্য গলির চওড়া মাপার একটি স্বাধীন প্রকল্প।
            কেউ আপত্তি করলে সেই জায়গা বাদ দিন।</span></li>
        <li>Do not photograph people's faces or inside homes. <span class="bn">মানুষের মুখ বা বাড়ির ভিতরের ছবি তুলবেন না।</span></li>
      </ul></div>
      <h3>Routes · পথ</h3>
      <ul>{''.join(f"<li><b>Route {k}</b>: {esc(v[0]['route'])}, {len(v)} points</li>" for k, v in sorted(routes.items()))}</ul>
      <h3>Afterwards · পরে</h3>
      <p>Type the numbers into <b>fieldcheck/points.csv</b> (columns tape_width_m and usable_width_m), save it as
      measurements.csv, and keep the photos named by point (A01.jpg …). The model's widths are kept separately and are
      only compared after all measuring is done. <span class="bn">মাপ শেষ হলে সংখ্যাগুলি fieldcheck/points.csv-এ লিখে
      measurements.csv নামে রাখুন; ছবিগুলি জায়গার নম্বর দিয়ে (A01.jpg …)। মডেলের মাপ আলাদা রাখা আছে, সব মাপা শেষ হলে তবেই তুলনা।</span></p>
    </div>
  </div>
  <div class="sig"><div>Measured by · মেপেছেন</div><div>Partner · সঙ্গী</div><div>Date · তারিখ</div></div>
  <div class="meta"><span>Mohanagar · open digital twin of Kolkata · shakhtar-sankur.github.io/Mohanagar</span><span>Map data © OpenStreetMap contributors</span></div>
</section>"""

pages = []
for code, pts in sorted(routes.items()):
    img = os.path.join(FC, f"route_{code}.png")
    mp = f'<img class="map" src="data:image/png;base64,{png64(img)}" alt="Route {code} map">' if os.path.exists(img) else ""
    trs = "".join(f"""<tr><td class="id">{p['id']}</td>
      <td class="st">{esc(p['street'])}<small>Ward {p['ward']} · {p['lat']}, {p['lon']}</small></td>
      <td class="qr"><img src="data:image/png;base64,{qr64(p['map_link'])}" alt=""></td>
      <td class="in"><span>m</span></td><td class="in"><span>m</span></td><td class="in"><span>hh:mm</span></td>
      <td class="in"><span>#</span></td><td class="in wide"></td></tr>""" for p in pts)
    head = """<tr><th>Point</th><th>Street · ward<span class="bn">রাস্তা · ওয়ার্ড</span></th><th>Map<span class="bn">ম্যাপ</span></th>
      <th>Wall to wall<span class="bn">দেওয়াল থেকে দেওয়াল</span></th><th>Usable width<span class="bn">ব্যবহারযোগ্য চওড়া</span></th>
      <th>Time<span class="bn">সময়</span></th><th>Photo<span class="bn">ছবি</span></th><th>Notes<span class="bn">মন্তব্য</span></th></tr>"""
    half = (len(pts) + 1) // 2
    body1 = "".join(trs.split("</tr>")[i] + "</tr>" for i in range(half))
    body2 = "".join(trs.split("</tr>")[i] + "</tr>" for i in range(half, len(pts)))
    pages.append(f"""<section class="page"><div class="bar"></div>
      <h2>Route {code} · {esc(pts[0]['route'])}</h2><p class="bn" style="margin:0 0 6px">পথ {code} · নম্বর ধরে হাঁটুন ১ থেকে {str(len(pts)).translate(BN)}</p>
      {mp}<table>{head}{body1}</table></section>
      <section class="page"><div class="bar"></div><h2>Route {code} (continued)</h2>
      <table>{head}{body2}</table>
      <div class="sig"><div>Measured by · মেপেছেন</div><div>Partner · সঙ্গী</div><div>Date · তারিখ</div></div></section>""")

doc = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Lane width field check · Mohanagar</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&family=Inter:wght@400;600&family=Noto+Sans+Bengali:wght@400;600;700&display=swap">
<style>{CSS}</style></head><body>{intro}{''.join(pages)}</body></html>"""
out = os.path.join(FC, "sheet.html"); open(out, "w").write(doc)
chrome = (glob.glob("/opt/pw-browsers/chromium-*/chrome-linux*/chrome") or [None])[0]
if chrome:
    subprocess.run([chrome, "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer", "--virtual-time-budget=15000",
                    f"--print-to-pdf={os.path.join(FC, 'Field-Check-Sheet.pdf')}", "file://" + os.path.abspath(out)], check=True, capture_output=True)
    print("wrote", os.path.join(FC, "Field-Check-Sheet.pdf"))
print("wrote", out)
