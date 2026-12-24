"""Weighted sums (logistic regression) with different sets of fields, each scored on the year it wasn't fitted on.
AD_DATA=... python3 lines.py [name ...]"""
import sys, time
from concurrent.futures import ProcessPoolExecutor
from learn import *

def derive(x, names):
    """The fields a weighted sum can use as they are: roots and logs of peaked ones, and CAPE and shear together."""
    f = lambda n: x[:, names.index(n)].astype(np.float32)
    root = lambda v: np.sqrt(np.clip(v, 0, None))
    return {**{n: f(n) for n in names}, "r_mucape": root(f("mucape")), "r_mlcape": root(f("mlcape")), "cape_shear": root(f("mucape")) * np.clip(f("shear"), 0, 30),
            "l_scp": np.log1p(np.clip(f("scp"), 0, None)), "l_stp": np.log1p(np.clip(f("stp"), 0, None)), "l_clim": np.log(f("clim") + .1), "cin": np.clip(f("mlcin"), -150, 0),
            "r_uh25_s4": root(f("uh25_s4")), "r_uh75_s4": root(f("uh75_s4")), "r_uh25_s7": root(f("uh25_s7")), "r_srh1": root(f("srh1")), "r_srh3": root(f("srh3"))}

CORE = ["r_uh25_s4", "r_uh75_s4", "r_uh25_s7", "up_s5", "ltng_s5", "wind_s2", "wind_s5", "hail_s5", "ref_max2", "ref_s5", "ref40_hours"]
AIRS = ["r_mucape", "r_mlcape", "cin", "shear", "cape_shear", "r_srh1", "lcl", "l_scp", "l_stp", "pwat", "lapse", "td2"]
SEEN = ["mesh_moved", "seen50_moved", "mesh_s2", "mesh_s6", "seen50_s6", "seen_max2"]
# In the order choose_fields.py added them.
STEP = ["r_uh25_s4", "l_clim", "up_s2", "r_mucape", "uh02_s5", "cape_shear", "lcl", "lapse", "mesh_max2", "r_srh3", "ref_max2", "hail_s2", "l_stp", "td2_change", "wind_s2", "ref40_hours", "seen50_moved", "uh75_s4", "sbcin", "uh02_s2"]
SETS = {
    "step8": STEP[:8], "step14": STEP[:14], "step20": STEP,
    "all+": None,
    "core": CORE + AIRS + SEEN + ["l_clim"],
    "core-seen": CORE + AIRS + ["l_clim"],
    "core-clim": CORE + AIRS + SEEN,
    "core-air": CORE + SEEN + ["l_clim"],
    "core-storm": AIRS + SEEN + ["l_clim"],
    "twelve": ["r_uh25_s4", "r_uh25_s7", "up_s5", "wind_s2", "ref_max2", "ltng_s5", "r_mucape", "cape_shear", "cin", "l_scp", "mesh_moved", "l_clim"],
    "eight": ["r_uh25_s4", "r_uh25_s7", "up_s5", "wind_s2", "r_mucape", "cape_shear", "mesh_moved", "l_clim"],
    "four": ["r_uh25_s4", "r_uh25_s7", "up_s5", "l_clim"],
}
THR = [.06, .08, .1, .11, .12, .13, .14, .15, .16, .17, .18, .2, .22, .25, .3]

def fold(year):
    names = json.load(open(f"{S}/choose-x/names.json")); rs = files("choose"); [reports(y) for y in range(2021, 2025)]
    x, y, w = sample([r for r in rs if r[1][:4] != year], list(range(len(names))), seed=7)
    d = derive(x, names); ms = {}
    for k in WANT:
        cols = SETS[k] or list(d); ms[k] = (cols, fit(model("line"), np.stack([d[c] for c in cols], 1), y, w))
    test = [r for r in rs if r[1][:4] == year]; out = {k: [] for k in WANT}
    for t, day, p in test:
        d = derive(np.load(p), names); r = reports_between(t + WINDOW[0], t + WINDOW[1]); h = hits(r)
        for k, (cols, m) in ms.items():
            g = grid(m.predict_proba(np.stack([d[c] for c in cols], 1))[:, 1]); SAVE == k and np.save(f"{S}/choose-p-{k}/{t:%Y%m%d%H}.npy", g[land()]); out[k].append([score_run(g >= q, r, h) for q in THR])
    return out, [r[1] for r in test], {k: dict(zip(c, m[-1].coef_[0].round(3).tolist())) for k, (c, m) in ms.items()}

if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = "1"; SAVE = os.environ.get("SAVE"); SAVE and os.makedirs(f"{S}/choose-p-{SAVE}", exist_ok=True); WANT = sys.argv[1:] or list(SETS); land(); t0 = time.time()
    with ProcessPoolExecutor(4) as ex: parts = list(ex.map(fold, ("2021", "2022", "2023", "2024")))
    days = [d for p in parts for d in p[1]]
    for k in WANT:
        c = np.array([r for p in parts for r in p[0][k]]); s = summary(c.sum(0)); i = int(np.nanargmax(s["csi"])); lo, hi = interval(by_day(c, days)[:, i], lambda v: summary(v)["csi"])
        print(f"{k:12s} {len(parts[0][2][k]):3d} fields >= {THR[i]}: CSI {s['csi'][i]:.3f} ({lo:.3f}-{hi:.3f}) found {s['found'][i]:.2f} right {s['right'][i]:.2f} nothing {s['nothing'][i]:.2f} areas/writing {s['areas'][i] / len(days):.2f}")
        o = np.load(f"{S}/choose-opponents.npz"); b = max(range(o["counts"].shape[1]), key=lambda j: np.nan_to_num(summary(o["counts"].sum(0))["csi"])[j]); pair = np.concatenate([by_day(c, days)[:, i], by_day(o["counts"], o["days"])[:, b]], 1)
        print("   better than the best simple rule by {:.3f} to {:.3f}".format(*interval(pair, lambda v: summary(v[:7])["csi"] - summary(v[7:])["csi"])), {q: [round(float(s[n][j]), 2) for n in ("csi", "found", "right")] for j, q in enumerate(THR) if .08 <= q <= .2})
        if len(parts[0][2][k]) < 13: print("   weights", parts[0][2][k])
    print(f"[{time.time() - t0:.0f} s]")
