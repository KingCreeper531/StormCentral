"""The simple opponents at many settings. AD_DATA=... python3 opponents.py choose > the table; counts go to <folder>-opponents.npz"""
import sys
from multiprocessing import Pool
from common import *
from features import disc
from scipy.ndimage import maximum_filter as top

UH = [25, 50, 75, 100, 125, 150]
RULES = ([("uh", r, t) for r in (1, 2, 3, 4, 5) for t in UH] + [(f"uh{k}_{s}", 0, t) for k in (25, 75) for s in ("s4", "s7") for t in (.01, .02, .03, .05, .08, .12, .18, .25, .35)]
         + [(n, 0, t) for n in ("scp", "stp") for t in (.25, .5, 1, 2, 3, 4, 6, 8, 12)] + [(n + "+storm", 0, t) for n in ("scp", "stp") for t in (.05, .1, .25, .5, 1, 2, 3, 4, 6, 8)]
         + [("clim", 0, t) for t in (1, 2, 3, 4, 5, 6, 7, 8, 10)])
FAMILY = {"uh": "updraft swaths", "uh25_s4": "updraft swaths, smoothed", "uh25_s7": "updraft swaths, smoothed", "uh75_s4": "updraft swaths, smoothed", "uh75_s7": "updraft swaths, smoothed",
          "scp": "supercell parameter", "stp": "tornado parameter", "scp+storm": "supercell parameter with a model storm", "stp+storm": "tornado parameter with a model storm", "clim": "climatology"}

def grid(v):
    g = np.zeros((ROWS, COLS), np.float32); g[land()] = v; return g

def work(a):
    t, p = a; x = np.load(p); f = lambda n: grid(x[:, NAMES.index(n)])
    rs = reports_between(t + WINDOW[0], t + WINDOW[1]); h = hits(rs)
    uh, storm = f("uh_max0"), f("ref_max2") >= 40; wide = {r: top(uh, footprint=disc(r)) for r in (1, 2, 3, 4, 5)}; c = {}
    out = []
    for n, r, thr in RULES:
        if n == "uh": m = wide[r] >= thr
        else:
            b = n.split("+")[0]; c.setdefault(b, f(b)); m = c[b] >= thr
            if "+" in n: m = m & storm
        out.append(score_run(m, rs, h))
    return np.array(out)

def table(folder):
    global NAMES
    NAMES = json.load(open(f"{S}/{folder}-x/names.json")); rs = [(t, d) for t, d, _ in runs(folder) if os.path.exists(f"{S}/{folder}-x/{t:%Y%m%d%H}.npy")]
    for y in sorted({t.year for t, _ in rs} | {t.year + 1 for t, _ in rs if t.month == 12 and t.day == 31}):
        if os.path.exists(f"{S}/obs/lsr{y}.csv"): reports(y)
    land()
    with Pool(int(os.environ.get("PROCS", 4))) as pool: c = np.array(pool.map(work, [(t, f"{S}/{folder}-x/{t:%Y%m%d%H}.npy") for t, _ in rs], 16))
    np.savez(f"{S}/{folder}-opponents.npz", counts=c, days=[d for _, d in rs], runs=[f"{t:%Y%m%d%H}" for t, _ in rs]); return c, [d for _, d in rs]

if __name__ == "__main__":
    c, days = table(sys.argv[1]); d = by_day(c, days); tot = d.sum(0); s = summary(tot); n = len(d)
    print(f"{n} days, {len(days)} runs, {tot[0, 4]:.0f} reports in the windows, {tot[0, 2]:.0f} squares hit")
    for fam in dict.fromkeys(FAMILY.values()):
        i = max((k for k, r in enumerate(RULES) if FAMILY[r[0]] == fam), key=lambda k: np.nan_to_num(s["csi"][k]))
        lo, hi = interval(d[:, i], lambda v: summary(v)["csi"])
        print(f"{fam:42s} {RULES[i]!s:26s} CSI {s['csi'][i]:.3f} ({lo:.3f}-{hi:.3f}) found {s['found'][i]:.2f} right {s['right'][i]:.2f} nothing {s['nothing'][i]:.2f} areas/writing {s['areas'][i] / len(days):.2f}")
