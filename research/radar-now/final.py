"""The closed days, once, with choice.json as pushed. `python final.py`"""
import json, os, sys
import numpy as np
from cases import S
which = sys.argv[1] if len(sys.argv) > 1 else "closed"
a = np.load(f"cases-{which}.npz")["a"]; best = json.load(open("choice.json"))
N = "t i wet snow near gauge  c0 m0 h0 k0 x0 y0  c1 m1 h1 k1 x1 y1  c2 m2 h2 k2 x2 y2  rqi beam dist mm around temp dep airport own here broad over nearest".split(); A = {n: a[:, k] for k, n in enumerate(N)}
day = (A["t"] // 86400).astype(int); D = np.unique(day); rng = np.random.default_rng(5); month = np.array([int(str(np.datetime64(int(t), "s"))[5:7]) for t in A["t"]]); winter = np.isin(month, (11, 12, 1, 2, 3)); west = np.array([S[int(i)][2] < -104 for i in A["i"]])
def share(sel, hit):
    if not sel.any(): return "no case"
    c = np.array([((day == d) & sel).sum() for d in D]); h = np.array([((day == d) & sel & hit).sum() for d in D]); w = rng.integers(0, len(D), (1000, len(D))); cs = c[w].sum(1); ok = cs > 0
    lo, hi = np.percentile(100 * h[w].sum(1)[ok] / cs[ok], [2.5, 97.5]); return f"{100 * h.sum() / c.sum():.1f} ({lo:.0f}-{hi:.0f}), {c.sum()} cases, {(c > 0).sum()} days"
wet = A["wet"] > 0; fc = A["mm"] >= .1; rain = A["temp"] > 2; n = len(a)
print(which, n, "looks", len(D), "days, it fell in", wet.sum())
print("today's word right:", share(fc, wet), f"| wrong in 1,000 looks {1000 * (fc & ~wet).sum() / n:.2f} | finds {100 * (fc & wet).sum() / wet.sum():.0f} of 100")
def pick(c):
    s = ~fc & {"none": True, "forecast": A["around"] >= .1, "airport": A["airport"] > 0, "either": (A["around"] >= .1) | (A["airport"] > 0)}[c["witness"]]
    for p in range(c["scans"]): s = s & (A[f"{c['where']}{p}"] >= c["dbz"])
    for k, v in (("beam", "beam"), ("dry", "dep")):
        if c[k]: s = s & (A[v] <= c[k])
    return s & (A["rqi"] >= c["rqi"]) if c["rqi"] else s
for nm, kd in (("rain", rain), ("cold", ~rain)):
    if nm not in best: print("==", nm, "nothing chosen"); continue
    s = pick(best[nm]) & kd; print("==", nm, best[nm]); print("  all", share(s, wet)); print("  within 10 minutes", share(s, A["near"] > 0)); print("  the gauge had something in that hour", share(s, A["gauge"] > 0))
    for t, x in (("Nov-Mar", winter), ("Apr-Oct", ~winter), ("west", west), ("east", ~west)): print("  ", t, share(s & x, wet))
    for lo, hi in ((0, 1), (1, 2), (2, 3), (3, 99)): print("   beam", lo, hi, share(s & (A["beam"] >= lo) & (A["beam"] < hi), wet))
    print(f"  wrong in 1,000 looks {1000 * (s & ~wet).sum() / n:.2f} | looks changed in 1,000 {1000 * s.sum() / n:.1f} | finds {100 * (s & wet).sum() / (wet & ~fc).sum():.0f} of 100 the forecast missed; with today's word {100 * ((s | fc) & wet).sum() / wet.sum():.0f} of 100 in all")
print("== named only (rain or cold), the strongest within 2 km")
for x in (20, 25, 30): print("  from", x, "rain", share(~fc & rain & (A["m0"] >= x), wet), "| cold", share(~fc & ~rain & (A["m0"] >= x), wet))
print("   airport alone within 40 km, forecast dry", share(~fc & (A["airport"] > 0), wet))
for nm, kd in (("rain", rain), ("cold", ~rain)):
    c = best.get("B " + nm)
    for k in [c] if c else [dict(within=w, scans=1, beam=None) for w in (2, 10)]:
        s = fc & kd
        for p in range(k["scans"]): s = s & (A[f"{ {2: 'm', 5: 'x', 10: 'y'}[k['within']]}{p}"] < 5)
        if k["beam"]: s = s & (A["beam"] <= k["beam"])
        print("== B", nm, "CHOSEN" if c else "not chosen, shown", k, share(s, ~wet), "| Nov-Mar", share(s & winter, ~wet), "| Apr-Oct", share(s & ~winter, ~wet), "| gauge had nothing", share(s, A["gauge"] == 0))
