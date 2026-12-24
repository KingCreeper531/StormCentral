"""Live, refitted and measured against each other, each year scored with what was fitted on the others.
AD_DATA=... python3 compare.py mchoose"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fields import *
import learn, warnings; learn.KEEP = .01; warnings.filterwarnings("ignore")  # fewer squares without a report to fit on: scoring takes them all
from sklearn.ensemble import HistGradientBoostingClassifier
from concurrent.futures import ProcessPoolExecutor
ST = ["t_3", "td_3", "t_8", "td_8", "conv_3", "conv_6", "u_6", "v_6", "t_3_moved", "td_3_moved", "conv_3_moved", "td_3_x", "t_3_x", "conv_3_x"]
BA = ["b_cape", "b_td", "b_shear", "b_here", "b_cape_x"]
SETS = {"refitted": [], "stations": ST, "balloons": BA, "both": ST + BA}
CUTS = [.08, .09, .1, .11, .12, .13, .14, .15, .16, .17, .18, .2]
KIND = {"line": lambda: make_pipeline(StandardScaler(), LogisticRegression(C=.1, max_iter=400)),
        "trees": lambda: HistGradientBoostingClassifier(max_leaf_nodes=12, max_iter=120, learning_rate=.06, min_samples_leaf=800, l2_regularization=10, early_stopping=False, random_state=0)}

def list_of(folder): return [(t, d, f"{S}/{folder}-f/{t:%Y%m%d%H}.npy") for t, d, _ in runs(folder) if os.path.exists(f"{S}/{folder}-f/{t:%Y%m%d%H}.npy")]

def fold(a):
    folder, year = a; names = json.load(open(f"{S}/{folder}-f/names.json")); rs = list_of(folder); base = ["live"] + OWN; col = lambda s: [names.index(n) for n in base + SETS[s]]
    x, y, w = sample([r for r in rs if r[1][:4] != year], list(range(len(names))), seed=5); t0 = time.time(); print(year, len(x), "squares to fit on", flush=True); ms = {(s, k): (col(s), fit(KIND[k](), x[:, col(s)], y, w)) for s in SETS for k in KIND}
    print(year, f"fitted, {time.time() - t0:.0f} s", flush=True); out, test = [], [r for r in rs if r[1][:4] == year]
    for t, _, p in test:
        v = np.load(p).astype(np.float32); r = reports_between(t + WINDOW[0], t + WINDOW[1]); h = hits(r); row = [[score_run(grid(1 / (1 + np.exp(-v[:, 0]))) >= CUT, r, h)] * len(CUTS)]
        for c, m in ms.values(): g = grid(m.predict_proba(v[:, c])[:, 1]); row.append([score_run(g >= q, r, h) for q in CUTS])
        out.append(row)
    return np.array(out), test

if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = "1"; land(); folder = sys.argv[1]; years = sorted({r[1][:4] for r in list_of(folder)}); keys = ["live"] + [f"{s} {k}" for s in SETS for k in KIND]
    with ProcessPoolExecutor(4) as ex: parts = list(ex.map(fold, [(folder, y) for y in years]))
    c = np.concatenate([p[0] for p in parts]); test = [r for p in parts for r in p[1]]; days = [r[1] for r in test]; best = {}
    print(len(set(days)), "days", len(test), "writings")
    for i, k in enumerate(keys):
        q = summary(c[:, i].sum(0)); j = int(np.nanargmax(q["csi"])); best[k] = by_day(c[:, i, j], days); print(f"{k:16s} >= {CUTS[j] if i else CUT}: CSI {q['csi'][j]:.4f} found {q['found'][j]:.3f} right {q['right'][j]:.3f} drawn {q['drawn'][j]:.0f}", end="")
        for o in ["live"] + [f"refitted {k.split()[-1]}"] * (i > 2):
            if i: d = np.concatenate([best[k], best[o]], 1); f = lambda v: summary(v[:7])["csi"] - summary(v[7:])["csi"]; lo, hi = interval(d, f); print(f"; less {o}: {f(d.sum(0)):+.4f} ({lo:+.4f} to {hi:+.4f})", end="")
        print()
    np.savez(f"{S}/{folder}-compare.npz", counts=c, days=days, keys=keys, hours=[r[0].hour for r in test])
