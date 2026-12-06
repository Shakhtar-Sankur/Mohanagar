"""Height check (an analysis, not part of the weekly build; needs scikit-learn).

Can the satellite height estimate be corrected? Features from the 2023 height grid under each building with a mapped
height; models scored with spatial cross-validation (1 km squares held out), against the current 75th-percentile rule."""
import json, numpy as np
from shapely.geometry import Polygon
from rasterio import features
from affine import Affine
from sklearn.model_selection import GroupKFold
from sklearn.linear_model import HuberRegressor
from sklearn.ensemble import HistGradientBoostingRegressor
import os
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..") + "/"
B = [b for b in json.load(open(R + "model/buildings.json")) if b["hs"] == "osm" and b["h"]]
G = [Polygon(b["xy"][0]) for b in B]
z = np.load(R + "cache/ext/heights_2023.npz"); H = z["height"]; (x0, y1), c = z["origin"], float(z["cell"])
lab = features.rasterize(((g, k + 1) for k, g in enumerate(G)), out_shape=H.shape, transform=Affine(c, 0, x0, 0, -c, y1), fill=0, dtype="int32")
idx = lab.ravel(); order = np.argsort(idx, kind="stable"); st = np.searchsorted(idx[order], np.arange(1, len(G) + 2)); hv = H.ravel()
X, y, grp, kind = [], [], [], []
for k, (b, g) in enumerate(zip(B, G)):
    cells = order[st[k]:st[k + 1]]
    if len(cells) == 0:
        p = g.representative_point(); r, q = int((y1 - p.y) / c), int((p.x - x0) / c); cells = np.array([r * H.shape[1] + q])
    h = hv[cells]; h = h[np.isfinite(h)]
    if not len(h): continue
    X.append([np.percentile(h, 50), np.percentile(h, 75), np.percentile(h, 90), h.max(), h.mean(), np.log(g.area + 1), len(h)])
    y.append(b["h"]); cx, cy = g.centroid.coords[0]; grp.append(int(cx // 1000) * 1000 + int(cy // 1000)); kind.append(b["kind"])
X, y, grp = np.array(X), np.array(y), np.array(grp)
KIND = {k: i for i, k in enumerate(sorted(set(kind)))}; Xk = np.column_stack([X, [KIND[k] for k in kind]])
print(len(y), "buildings with a mapped height and satellite cells;", len(set(grp)), "1 km squares")
def rep(name, pred):
    e = pred - y; print(f"{name:44} median abs {np.median(np.abs(e)):4.1f} m | within 3 m {np.mean(np.abs(e) <= 3) * 100:5.1f}% | within 5 m {np.mean(np.abs(e) <= 5) * 100:5.1f}% | bias {e.mean():+5.1f} m")
rep("current: 75th percentile", X[:, 1]); rep("90th percentile", X[:, 2]); rep("maximum", X[:, 3])
cv = GroupKFold(n_splits=5)
def cvpred(make, Xm, logt=False):
    out = np.zeros(len(y))
    for tr, te in cv.split(Xm, y, grp):
        m = make(); m.fit(Xm[tr], np.log(y[tr]) if logt else y[tr]); p = m.predict(Xm[te]); out[te] = np.exp(p) if logt else p
    return out
rep("robust linear on grid statistics (CV)", cvpred(lambda: HuberRegressor(max_iter=500), X))
rep("gradient boosting, grid statistics (CV)", cvpred(lambda: HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=15, l2_regularization=1.0), X, True))
rep("gradient boosting + building kind (CV)", cvpred(lambda: HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=15, l2_regularization=1.0, categorical_features=[X.shape[1]]), Xk, True))
# by mapped height: a correction fitted on mapped buildings (taller than typical) must not make small houses worse
lin = cvpred(lambda: HuberRegressor(max_iter=500), X)
for lo, hi in [(0, 8), (8, 12), (12, 20), (20, 200)]:
    s = (y >= lo) & (y < hi)
    for name, p in [("75th percentile", X[:, 1]), ("linear correction", lin)]:
        e = p[s] - y[s]; print(f"  mapped {lo:>3}-{hi:<3} m n={s.sum():4} {name:18} within 3 m {np.mean(np.abs(e) <= 3) * 100:5.1f}%  bias {e.mean():+5.1f} m")
print("mapped heights: median", np.median(y), "m; buildings over 20 m:", int((y > 20).sum()))
