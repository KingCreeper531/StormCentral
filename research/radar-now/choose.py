"""Every combination of RULE.md on the open days, and its choice; writes choice.json. `python choose.py show` first prints the shares."""
import itertools, json, sys
import numpy as np
from cases import S
a = np.load("cases-open.npz")["a"]
N = "t i wet snow near gauge  c0 m0 h0 k0 x0 y0  c1 m1 h1 k1 x1 y1  c2 m2 h2 k2 x2 y2  rqi beam dist mm around temp dep airport own here broad over nearest".split(); A = {n: a[:, k] for k, n in enumerate(N)}
day = (A["t"] // 86400).astype(int); D = np.unique(day); rng = np.random.default_rng(3)
def share(sel, hit, n=1000):
    """Of 100, with the range by days, cases and days."""
    if not sel.any(): return None
    c = np.array([((day == d) & sel).sum() for d in D]); h = np.array([((day == d) & sel & hit).sum() for d in D]); w = rng.integers(0, len(D), (n, len(D))); cs = c[w].sum(1); ok = cs > 0
    lo, hi = np.percentile(100 * h[w].sum(1)[ok] / cs[ok], [2.5, 97.5]); return round(100 * h.sum() / c.sum(), 1), round(lo), round(hi), int(c.sum()), int((c > 0).sum())
wet = A["wet"] > 0; fc = A["mm"] >= .1; rain = A["temp"] > 2
if __name__ == "__main__":
    print(len(a), "cases", len(D), "days; fell in", wet.sum()); print("today's word (forecast alone): right", share(fc, wet), "| false in 1,000 looks", round(1000 * (fc & ~wet).sum() / len(a), 2), "| finds", round(100 * (fc & wet).sum() / wet.sum()))
    print("  forecast wet, right or within 10 min", share(fc, A["near"] > 0)); 
    for nm, kd in (("rain", rain), ("cold", ~rain)):
        print("==", nm, "forecast dry, strongest within 2 km:")
        for lo, hi in ((-200, 5), (5, 20), (20, 25), (25, 30), (30, 35), (35, 40), (40, 90)): s = ~fc & kd & (A["m0"] >= lo) & (A["m0"] < hi); print("  ", lo, hi, share(s, wet), "within 10 min", (share(s, A["near"] > 0) or [0])[0])
        print("   half of 2 km from 20/25/30/35:", *[share(~fc & kd & (A["h0"] >= x), wet) for x in (20, 25, 30, 35)])
        for lo, hi in ((0, 1), (1, 1.5), (1.5, 2), (2, 3), (3, 99)): print("   20 dBZ, beam", lo, hi, share(~fc & kd & (A["m0"] >= 20) & (A["beam"] >= lo) & (A["beam"] < hi), wet))
        for lo, hi in ((-9, 1), (1, 3), (3, 6), (6, 10), (10, 99)): print("   20 dBZ, dry air", lo, hi, share(~fc & kd & (A["m0"] >= 20) & (A["dep"] >= lo) & (A["dep"] < hi), wet))
        for n, w in (("around", A["around"] >= .1), ("airport", A["airport"] > 0), ("neither", (A["around"] < .1) & (A["airport"] == 0))): print("   20 dBZ, witness", n, share(~fc & kd & (A["m0"] >= 20) & w, wet))
    best = {}
    WIT = {"none": np.ones(len(a), bool), "forecast": A["around"] >= .1, "airport": A["airport"] > 0}; WIT["either"] = WIT["forecast"] | WIT["airport"]
    for nm, kd in (("rain", rain), ("cold", ~rain)):
        base = ~fc & kd; res = []
        for dbz, wh, ps, bm, q, dp, wt in itertools.product((20, 25, 30, 35, 40), "mhk", (1, 2, 3), (1, 1.5, 2, 3, None), (None, .5, .8), (3, 6, 10, None), WIT):
            s = base & WIT[wt]
            for p in range(ps): s = s & (A[f"{wh}{p}"] >= dbz)
            if bm: s = s & (A["beam"] <= bm)
            if q: s = s & (A["rqi"] >= q)
            if dp: s = s & (A["dep"] <= dp)
            n = s.sum()
            if n < 300 or len(np.unique(day[s])) < 20: continue
            h = (s & wet).sum(); res.append((h / n, int(h), int(n), int(ps > 1) + int(bm is not None) + int(q is not None) + int(dp is not None) + int(wt != "none") + int(wh != "m"), dict(dbz=dbz, where=wh, scans=ps, beam=bm, rqi=q, dry=dp, witness=wt)))
        res.sort(key=lambda r: -r[0]); print("==", nm, len(res), "combinations big enough; highest shares:"); [print("  ", round(100 * r[0], 1), r[1:4], r[4]) for r in res[:4]]
        ok = [r for r in res if r[0] >= .88]
        for f in (.88, .85, .8, .75, .7):
            z = [r for r in res if r[0] >= f]
            if z: m = max(z, key=lambda r: r[1]); print("   most found at", f, round(100 * m[0], 1), m[1:4], m[4])
        if ok: most = max(r[1] for r in ok); c = min((r for r in ok if r[1] >= .95 * most), key=lambda r: (r[3], -r[1])); best[nm] = c[4]; print("  CHOICE", round(100 * c[0], 1), c[1:])
        else: print("  NO CHOICE: none reaches 88")
    for nm, kd in (("rain", rain), ("cold", ~rain)):
        print("== B", nm); res = []
        for r, n, bm in itertools.product("mxy", (1, 2), (1, 1.5, 2, 3, None)):
            s = fc & kd
            for p in range(n): s = s & (A[f"{r}{p}"] < 5)
            if bm: s = s & (A["beam"] <= bm)
            x = share(s, ~wet, 300)
            if x and x[3] >= 200 and x[4] >= 20: res.append((x, dict(within={"m": 2, "x": 5, "y": 10}[r], scans=n, beam=bm)))
        for x in sorted(res, key=lambda r: -r[0][0])[:5]: print("  ", *x)
        ok = [r for r in res if r[0][0] >= 88]
        if ok: best["B " + nm] = max(ok, key=lambda r: r[0][3])[1]; print("  CHOICE", best["B " + nm])
        else: print("  NO CHOICE")
    if sys.argv[1:] != ["show"]: json.dump(best, open("choice.json", "w"), indent=1)
