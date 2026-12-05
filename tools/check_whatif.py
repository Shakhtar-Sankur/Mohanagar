"""Check the viewer's what-if simulator against the model itself.

Widens one lane (given by its two ends, longitude and latitude) to a new clear width, runs tools/vehicles.py's own
street-graph and reach code before and after, and counts the buildings inside the 144 wards whose hose band improves.
The viewer does the same in the browser; the two counts should agree.

    python3 tools/check_whatif.py 88.381406 22.532007 88.381486 22.534905 3.0 [engine|tender|bike]
"""
import os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
src = open(os.path.join(HERE, "vehicles.py")).read()
head, rest = src.split("# one street graph", 1)
graph_and_reach = "# one street graph" + rest.split("\nR = {}", 1)[0]
g = {"__file__": os.path.join(HERE, "vehicles.py")}
exec(compile(head, "vehicles.py", "exec"), g)                          # roads, clearance, narrowest width per road

x0, y0, x1, y1, width = map(float, sys.argv[1:6]); vkey = sys.argv[6] if len(sys.argv) > 6 else "engine"
a = np.array(g["TO_M"].transform(x0, y0)); b = np.array(g["TO_M"].transform(x1, y1))
hits = [k for k, r in enumerate(g["roads"]) if len(r["xy"]) > 1 and
        min(np.hypot(*(np.array(r["xy"][0]) - a)) + np.hypot(*(np.array(r["xy"][-1]) - b)),
            np.hypot(*(np.array(r["xy"][0]) - b)) + np.hypot(*(np.array(r["xy"][-1]) - a))) < 3]
if not hits: sys.exit("no road has those two ends")
k = hits[0]; print("road", k, g["roads"][k].get("name", ""), "clear width now", round(g["narrow"].get(k, float("inf")), 2), "m")

def bands(narrow):
    g["narrow"] = narrow
    exec(compile(graph_and_reach, "vehicles.py", "exec"), g)
    v = next(v for v in g["VEHICLES"] if v["key"] == vkey)
    h = g["reach"](v)["hose"]
    return np.where(h <= 30, 0, np.where(h <= 90, 1, 2)), h

before_n = dict(g["narrow"])
b0, h0 = bands(dict(before_n))
after_n = dict(before_n); after_n[k] = max(width, before_n.get(k, 0))
b1, h1 = bands(after_n)
inside = g["inside"]
gain = inside & (b1 < b0)
print(f"{vkey}: widening to {width} m brings {int((inside & (b1 == 0) & (b0 > 0)).sum())} buildings within 30 m; "
      f"{int((inside & (b0 == 2) & (b1 < 2)).sum())} are no longer beyond 90 m; {int(gain.sum())} improve in all")
