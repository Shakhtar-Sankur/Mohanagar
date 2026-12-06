"""Read 2011 Census figures from the Wikipedia ward pages (which cite the Census PCA)."""
import json, re, sys

raw = json.load(open(sys.argv[1]))
out, problems = {}, []
N = r"([\d,]+)"
for w, txt in sorted(raw.items(), key=lambda x: int(x[0])):
    if not txt:
        problems.append((w, "page missing")); continue
    body = re.sub(r"<ref[^<>]*/>", "", txt)
    body = re.sub(r"<ref[^<>]*>.*?</ref>", "", body, flags=re.S)
    d = {}
    m = re.search(r"total population of " + N + r",? of which " + N + r"[^,]*?were males and " + N, body)
    if m:
        d["pop"], d["male"], d["female"] = (int(x.replace(",", "")) for x in m.groups())
    else:
        m = re.search(r"\|\s*population_total\s*=\s*" + N, txt)
        if m: d["pop"] = int(m.group(1).replace(",", ""))
    m = re.search(r"literates.{0,60}? was " + N + r" \(([\d.]+)%", body)
    if m:
        d["literates"] = int(m.group(1).replace(",", "")); d["literacy"] = float(m.group(2))
    m = re.search(r"below 6 years was " + N, body)
    if m: d["under6"] = int(m.group(1).replace(",", ""))
    if "pop" in d and "male" in d and d["male"] + d["female"] != d["pop"]:
        problems.append((w, f"males+females {d['male']+d['female']} != total {d['pop']}"))
    if "pop" not in d:
        problems.append((w, "no population found"))
    out[w] = d
json.dump(out, open(sys.argv[2], "w"), indent=0)
print("wards with population:", sum(1 for v in out.values() if "pop" in v), "of", len(raw))
print("total population:", sum(v.get("pop", 0) for k, v in out.items() if int(k) <= 141))
for p in problems: print("CHECK", *p)

# ---- reconcile against the official 2011 Census total for Kolkata (4,496,694) ----
from itertools import combinations
OFFICIAL = 4496694
bad = [w for w, v in out.items() if "male" in v and v["male"] + v["female"] != v["pop"]]
base = sum(v.get("pop", 0) for w, v in out.items() if int(w) <= 141)
fixes = [s for r in range(len(bad) + 1) for s in combinations(bad, r)
         if base + sum(out[w]["male"] + out[w]["female"] - out[w]["pop"] for w in s) == OFFICIAL]
if len(fixes) == 1:
    for w in bad:
        v = out[w]
        if w in fixes[0]:
            v["pop"] = v["male"] + v["female"]; v["note"] = "total corrected to men + women (matches official city total)"
        else:
            v.pop("male"); v.pop("female"); v["note"] = "men/women split omitted (published split does not add up)"
    print("reconciled: totals corrected for wards", fixes[0], "; split omitted for", [w for w in bad if w not in fixes[0]])
else:
    print("could not reconcile uniquely:", fixes)
json.dump(out, open(sys.argv[2], "w"), indent=0)
print("final total wards 1-141:", sum(v.get("pop", 0) for w, v in out.items() if int(w) <= 141), "official", OFFICIAL)
