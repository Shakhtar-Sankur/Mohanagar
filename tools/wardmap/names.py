"""Name normalisation and matching between Schedule II text and OpenStreetMap."""
import re
from rapidfuzz import fuzz, process

ABBR = [
    (r"\bd\.?\s*h\.?\s*(road|rd)\b", "diamond harbour road"),
    (r"\ba\.?\s*j\.?\s*c\.?\s*bose\b", "acharya jagadish chandra bose"),
    (r"\bj\.?\s*c\.?\s*bose\b", "jagadish chandra bose"),
    (r"\be\.?\s*m\.?\s*by\s*-?\s*pass\b", "eastern metropolitan bypass"),
    (r"\bc\.?\s*i\.?\s*t\.?\s*road\b", "cit road"),
    (r"\bs\.?\s*p\.?\s*mukherjee\b", "shyama prasad mukherjee"),
    (r"\bn\.?\s*s\.?\s*c\.?\s*bose\b", "netaji subhas chandra bose"),
    (r"\bs\.?\s*n\.?\s*banerjee\b", "surendranath banerjee"),
    (r"\bb\.?\s*t\.?\s*road\b", "barrackpore trunk road"),
    (r"\bg\.?\s*t\.?\s*road\b", "grand trunk road"),
    (r"\bt\.?\s*c\.?\s*road\b", "tollygunge circular road"),
    (r"\bm\.?\s*g\.?\s*road\b", "mahatma gandhi road"),
    (r"\bc\.?\s*r\.?\s*avenue\b", "chittaranjan avenue"),
    (r"\bs\.?\s*n\.?\s*roy\b", "s n roy"),
    (r"\bj\.?\s*l\.?\s*nehru\b", "jawaharlal nehru"),
    (r"\bjahawar\s*lal\b", "jawaharlal"),
    (r"\bjawahar\s*lal\b", "jawaharlal"),
    (r"\bacharyya\b", "acharya"),
    (r"\ba\.?\s*p\.?\s*c\.?\s*road\b", "acharya prafulla chandra road"),
    (r"\br\.?\s*b\.?\s*connector\b", "rash behari avenue connector"),
    (r"\btapsia\b", "topsia"),
    (r"\blead\s+channel\b", "lead canal"),
    (r"\bcossipore\b", "cossipore"),
    (r"\bc\.?\s*[il1]\.?\s*t\.?\s*road\b", "cit road"),
    (r"\bmonda[l!1\]]\b", "mondal"),
    (r"\btolly'?s?\s*nullah\b|\btolly\s*nala\b|\btoly'?s\s*nullah\b|\btelly'?s\s*nullah\b|\btally'?s\s*nullah\b", "adi ganga"),
    (r"\b(the\s+)?river\s+hooghly\b|\bhooghly\s+river\b|\bhugli\s+river\b|\briver\s+hugli\b", "hooghly river"),
    (r"\b(the\s+)?circular\s+canal\b", "circular canal"),
]
SUFFIX = [(r"\brd\b", "road"), (r"\bst\b", "street"), (r"\bln\b", "lane"), (r"\bave?\b", "avenue"),
          (r"\bsarani\b", "sarani"), (r"\bsharani\b", "sarani"), (r"\bsarini\b", "sarani")]
STOP = {"the", "road", "street", "lane", "sarani", "avenue", "row", "path", "place", "by", "lane"}


def norm(s):
    s = s.lower()
    s = re.sub(r"\(.*?\)", " ", s)
    s = s.replace("’", "'")
    for a, b in ABBR:
        s = re.sub(a, b, s)
    s = re.sub(r"[^a-z0-9' ]", " ", s)
    for a, b in SUFFIX:
        s = re.sub(a, b, s)
    s = s.replace("'", "")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def aliases(s):
    """The name and any name in brackets, e.g. 'Tangra Road(Pulin Khatik Road)'."""
    out = [s]
    out += re.findall(r"\((.*?)\)", s)
    return [norm(x) for x in out if norm(x)]


def kind_of(s):
    n = s.lower()
    if re.search(r"rail|permanent way|circular railway|metro", n):
        return "railway"
    if re.search(r"nullah|canal|channel|river|hooghly|khal|creek|ganga|drain", n):
        return "water"
    if re.search(r"mouza|boundary|municipal|line drawn|plot|premises|holding", n):
        return "other"
    return "road"


class Index:
    def __init__(self, osm_names):
        """osm_names: dict normalised_name -> list of feature ids."""
        self.map = osm_names
        self.keys = list(osm_names)

    def find(self, name, cutoff=88):
        best = None
        for a in aliases(name):
            if a in self.map:
                return a, 100
            m = process.extractOne(a, self.keys, scorer=fuzz.ratio, score_cutoff=cutoff)
            if m and (best is None or m[1] > best[1]):
                best = (m[0], m[1])
        return best if best else (None, 0)
