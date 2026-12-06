"""Civic details for each current ward from its Wikipedia page: neighbourhoods, constituencies,
police stations and the boundary description."""
import json, re, sys

raw = json.load(open(sys.argv[1]))


def plain(s):
    s = re.sub(r"<ref[^<>]*/>", "", s)
    s = re.sub(r"<ref[^<>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"'{2,}", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s+", " ", s).strip()


def field(t, name):
    m = re.search(r"\|\s*" + name + r"\s*=\s*([^\n]*)", t)
    return plain(m.group(1)) if m else ""


out = {}
for w, t in raw.items():
    if not t: continue
    info = {}
    types = {m.group(1): m.group(2) for m in re.finditer(r"\|\s*subdivision_type(\d)\s*=\s*([^\n]*)", t)}
    for i, ty in types.items():
        val = field(t, f"subdivision_name{i}")
        ty = plain(ty).lower()
        if "neighbourhood" in ty or "locality" in ty: info["neighbourhoods"] = val
        elif "assembly" in ty: info["assembly"] = re.sub(r"\s*\(.*?\)", "", val)
        elif "parliament" in ty or "lok sabha" in ty: info["loksabha"] = re.sub(r"\s*\(.*?\)", "", val)
    m = re.search(r"Ward No\. \d+ is bordered (.*?)\.(?:\s|$)", plain(t))
    if m: info["bounds"] = "Bordered " + m.group(1).strip() + "."
    m = re.search(r"served by (.*?) police stations? of", plain(t))
    if m: info["police"] = m.group(1).replace(" and ", ", ")
    out[w] = info
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=0)
have = lambda k: sum(1 for v in out.values() if v.get(k))
print({k: have(k) for k in ("neighbourhoods", "assembly", "loksabha", "bounds", "police")}, "of", len(out))
print(out.get("85"))
