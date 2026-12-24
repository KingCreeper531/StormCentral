"""Fits chances per square on three of the choosing years and scores them on the fourth, in turn.
AD_DATA=... python3 learn.py <name> <features: all | comma list | -comma list> <kind: trees | line> [leaves] [rounds]
Writes the chances to choose-p-<name>/ (land squares, float32)."""
import sys, time
from concurrent.futures import ThreadPoolExecutor
from common import *
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

KEEP = 0.03  # share of the squares without a report used for fitting, weighted up
THR = [.02, .03, .04, .05, .06, .07, .08, .1, .12, .14, .16, .18, .2, .225, .25, .3, .35, .4]

def files(folder): return [(t, d, f"{S}/{folder}-x/{t:%Y%m%d%H}.npy") for t, d, _ in runs(folder) if os.path.exists(f"{S}/{folder}-x/{t:%Y%m%d%H}.npy")]
def target(t, kinds="THW"): return hits(reports_between(t + WINDOW[0], t + WINDOW[1], kinds))[land()]

def sample(rs, cols, kinds="THW", seed=0):
    def one(a):
        i, (t, _, p) = a; y = target(t, kinds); rng = np.random.default_rng(seed + i); k = y | (rng.random(len(y)) < KEEP)
        return np.load(p, mmap_mode="r")[k][:, cols].astype(np.float32), y[k]
    with ThreadPoolExecutor(4) as ex: parts = list(ex.map(one, enumerate(rs)))
    x = np.concatenate([p[0] for p in parts]); y = np.concatenate([p[1] for p in parts]); return x, y, np.where(y, 1, 1 / KEEP)

def model(kind, leaves=16, rounds=150):
    if kind == "line": return make_pipeline(StandardScaler(), LogisticRegression(C=.1, max_iter=300))
    return HistGradientBoostingClassifier(max_leaf_nodes=leaves, max_iter=rounds, learning_rate=.08, min_samples_leaf=400, l2_regularization=5, early_stopping=False, random_state=0)

def fit(m, x, y, w):
    if hasattr(m, "steps"): return m.fit(x, y, logisticregression__sample_weight=w)
    return m.fit(x, y, sample_weight=w)

def pick(spec, names):
    if spec == "all": return list(range(len(names)))
    if spec[0] == "-":
        out = spec[1:].split(","); return [i for i, n in enumerate(names) if not any(n.startswith(o) for o in out)]
    return [names.index(n) for n in spec.split(",")]

def grid(v):
    g = np.zeros((ROWS, COLS), np.float32); g[land()] = v; return g

def score(folder, name, thr=THR):
    rs = [(t, d) for t, d, _ in files(folder)]
    def one(a):
        t = a[0]; p = grid(np.load(f"{S}/{folder}-p-{name}/{t:%Y%m%d%H}.npy")); r = reports_between(t + WINDOW[0], t + WINDOW[1]); h = hits(r)
        return [score_run(p >= q, r, h) for q in thr]
    with ThreadPoolExecutor(4) as ex: c = np.array(list(ex.map(one, rs)))
    np.savez(f"{S}/{folder}-score-{name}.npz", counts=c, days=[d for _, d in rs], thr=thr); return c, [d for _, d in rs]

if __name__ == "__main__":
    name, spec, kind = sys.argv[1:4]; size = [int(a) for a in sys.argv[4:]]
    names = json.load(open(f"{S}/choose-x/names.json")); cols = pick(spec, names); rs = files("choose"); t0 = time.time()
    os.makedirs(f"{S}/choose-p-{name}", exist_ok=True); [reports(y) for y in range(2021, 2025)]
    for year in ("2021", "2022", "2023", "2024"):
        m = fit(model(kind, *size), *sample([r for r in rs if r[1][:4] != year], cols))
        for t, d, p in rs:
            if d[:4] == year: np.save(f"{S}/choose-p-{name}/{t:%Y%m%d%H}.npy", m.predict_proba(np.load(p, mmap_mode="r")[:, cols].astype(np.float32))[:, 1].astype(np.float32))
    c, days = score("choose", name); s = summary(c.sum(0)); i = int(np.nanargmax(s["csi"]))
    lo, hi = interval(by_day(c, days)[:, i], lambda v: summary(v)["csi"])
    print(f"{name:14s} {len(cols):3d} fields, chance >= {THR[i]}: CSI {s['csi'][i]:.3f} ({lo:.3f}-{hi:.3f}) found {s['found'][i]:.2f} right {s['right'][i]:.2f} nothing {s['nothing'][i]:.2f} areas/writing {s['areas'][i] / len(days):.2f} [{time.time() - t0:.0f} s]", flush=True)
