"""Parse Schedule II (209 wards) from the notification text into JSON.

Output: wards.json  {ward: {"north": [names], "south": [...], "east": [...], "west": [...], "raw": {...}}}
"""
import json, re, sys

src, out = sys.argv[1], sys.argv[2]
text = open(src, encoding="utf-8", errors="ignore").read()
lines = text.splitlines()

# drop page footers and the header/notice text before Ward 1
HEAD = re.compile(r"^\s*Ward\s*(?:No)?\s*[-.]?\s*([0-9OlI]+)\s*$", re.I)
start = next(i for i, l in enumerate(lines) if HEAD.match(l))
end = next(i for i, l in enumerate(lines) if "By order of the Governor" in l)
body = [l for l in lines[start:end] if not re.search(r"Page \d+ of \d+", l)]

wards, cur, ward_no = {}, None, 0
for l in body:
    m = HEAD.match(l)
    if m:
        ward_no += 1
        n = int(m.group(1).replace("O", "0").replace("l", "1").replace("I", "1"))
        if n != ward_no:
            print(f"heading {n!r} where {ward_no} expected", file=sys.stderr)
        cur = wards.setdefault(ward_no, {"text": []})
        continue
    if l.strip():
        cur["text"].append(l.strip())

SIDE = re.compile(r"^On\s*(?:(?:the|rhe|tbe|th e)\s*)?(n[a-z]{3}h|s[a-z]{3}[hb]|e[a-z]{2}t|w[a-z]{2}t)\s*[-–—:]*\s*(.*)$", re.I)
SPLIT = re.compile(r"(?<=\S)\s+(?=On\s*(?:the|rhe|tbe)?\s*(?:n[a-z]{3}h|s[a-z]{3}[hb]|e[a-z]{2}t|w[a-z]{2}t)\b)", re.I)
SIDENAME = {"n": "north", "s": "south", "e": "east", "w": "west"}


def split_names(s):
    s = s.rstrip(" .\"'")
    parts = re.split(r",|;|\s&\s|\s+and\s+(?=[A-Z])", s)
    return [p.strip(" .-–—") for p in parts if p.strip(" .-–—")]


result = {}
for w, d in wards.items():
    sides, cur_side = {}, None
    for l in [x for t in d["text"] for x in SPLIT.split(t)]:
        m = SIDE.match(l)
        if m:
            cur_side = SIDENAME[m.group(1)[0].lower()]
            sides[cur_side] = m.group(2)
        elif cur_side:
            sides[cur_side] += " " + l
    result[w] = {k: split_names(v) for k, v in sides.items()}
    result[w]["raw"] = sides
    missing = {"north", "south", "east", "west"} - set(sides)
    if missing:
        print(f"ward {w}: missing sides {sorted(missing)}", file=sys.stderr)

json.dump(result, open(out, "w"), indent=1, ensure_ascii=False)
print(len(result), "wards parsed")
