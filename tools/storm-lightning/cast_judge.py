"""
Ours against LightningCast by the rules of LIGHTNINGCAST.md:  PEOPLE=<census file> python cast_judge.py <tables> <chances of the frozen version> <cast.py's folder> <cast_truth.py's folder> [list of days]
"""
import os
import sys

import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression

import gain as N
import grids_at as G
import train as T  # tornado-look's folds

C, warm, TIMES = N.C, lambda d: "04" <= d[5:7] <= "09", range(3, 9)
tables, chances, cast, truth = sys.argv[1:5]
NAMES = ("ours", "LightningCast at the place", "LightningCast within 10 km", "MRMS", "MRMS moved along")
ASKS = ("S, a flash in 60 minutes (its own)", "M, a stroke in 60 minutes", "A, a stroke in 30 minutes (ours)")
WHERE = ("all", "18 to 22 UTC", "02 and 04 UTC", "no flash within 25 km yet")
GROUNDS = ("MRMS 50%", "LightningCast 50%")
L = np.unique(np.r_[0.0005, np.geomspace(0.001, 0.1, 80), np.linspace(0.1, 0.95, 171), 1 - np.geomspace(0.05, 0.0005, 60)])
days = [d for d in open(sys.argv[5] if len(sys.argv) > 5 else f"{G.HERE}/cast-days.txt").read().split()]
G.R.allowed(days)
size, lost, used = len(G.Places().lat), {"no truth": 0, "no picture": 0, "ours has no number": 0}, 0
n = np.zeros((len(NAMES), len(WHERE), 4, len(L), len(days)))  # ground, then first ones of the three questions
every, base = np.zeros((len(WHERE), 3, len(days))), np.zeros((2, len(WHERE), 4, len(days)))
bins = np.zeros((3, 2, 2, 1001, len(days)))  # ours and LightningCast's two; S and A; places, struck
for i, d in enumerate(days):
    q = pd.read_parquet(f"{chances}/{d}.parquet") if os.path.exists(f"{chances}/{d}.parquet") else None
    x = pd.read_parquet(f"{tables}/{d}.parquet") if q is not None else None
    for k in TIMES:
        a = q._k.to_numpy() == k if q is not None else np.zeros(0, bool)
        t, c = (f"{f}/{d}_{k}.npy" for f in (truth, cast))
        why = "no truth" if not os.path.exists(t) else "no picture" if not os.path.exists(c) else "ours has no number" if not a.any() else None
        if why:
            lost[why] += 1
            continue
        used += 1
        t, c, p = np.load(t), np.load(c), q._place.to_numpy()[a]
        put = lambda v: np.bincount(p, v, size)
        m = np.max([np.nan_to_num(x[f"c_ch{s}_10"].to_numpy(float)[a]) if f"c_ch{s}_10" in x else np.zeros(a.sum()) for s in (0, 10, 20, 30)], 0)
        tie = np.nan_to_num(x["c_ch10_m10"].to_numpy(float)[a]) if "c_ch10_m10" in x else 0
        s = [put(q["all"].to_numpy()[a]), c[0], c[1], put(q._top.to_numpy()[a]) / 100, put(m + 0.001 * tie) / 100]
        first = [(t[1] > 0) & (t[0] == 0), (t[5] > 0) & (t[3] == 0), (t[4] > 0) & (t[3] == 0)]
        where = [np.ones(size, bool), np.full(size, k <= 5), np.full(size, k >= 7), t[2] > 25]
        grounds = [s[3] >= 0.4999, s[2] >= 0.5]
        for w, m in enumerate(where):
            if not m.any():
                continue
            every[w, :, i] += [(f & m).sum() for f in first]
            for g, b in enumerate(grounds):
                base[g, w, :, i] += [(b & m).sum(), *((b & m & f).sum() for f in first)]
            for j, v in enumerate(s):
                for h, f in enumerate((m, *(m & f for f in first))):
                    n[j, w, h, :, i] += np.histogram(v[f], np.r_[-1, L, 9])[0][::-1].cumsum()[::-1][1:]
        for j in range(3):
            z = np.rint(s[j] * 1000).astype(int)
            for o, y in enumerate((t[1] > 0, t[4] > 0)):
                bins[j, o, 0, :, i] += np.bincount(z, minlength=1001)
                bins[j, o, 1, :, i] += np.bincount(z, y, 1001)

free = [d for d in G.R.free() if d >= "2022-08-01"]
w = np.array([sum(warm(f) == warm(d) for f in free) / sum(warm(e) == warm(d) for e in days) for d in days])
W = C.draws(days) * w[:, None]
rate = lambda a, b, k=slice(None): f"{100 * (a[k] @ w[k]) / (b[k] @ w[k]):.1f} [{', '.join(f'{100 * v:.1f}' for v in C.between((a[k] @ W[k]) / np.maximum(b[k] @ W[k], 1e-9)))}]"
print(f"{len(days)} days, {used} times counted, left out for both: {lost}. 99% ranges. Places at a moment, not storms.")
for o, ask in enumerate(ASKS):
    for wh, name in enumerate(WHERE):
        for g, ground in enumerate(GROUNDS):
            goal, e = base[g, wh, 0] @ w, every[wh, o]
            got = [C.at_marks(n[j, wh], w, goal) for j in range(len(NAMES))]
            see = [x[1 + o] for x, _ in got]
            best = 1 if see[1] @ w > see[2] @ w else 2
            big = np.setdiff1d(np.arange(len(days)), np.argsort(-e, kind="stable")[:3])
            decides = "   <- DECIDES" if wh == 0 and g == (1 if o == 0 else 0) else ""
            print(f"\n{ask} | {name} | ground of {ground} | {int(e.sum())} first ones{decides}")
            for j, nm in enumerate(NAMES):
                print(f"  {nm:28s} {rate(see[j], e)}{'' if got[j][1] else '  (covers less ground at any level)'}")
            print(f"  ours more than LightningCast ({'place' if best == 1 else 'within 10 km'}) {rate(see[0] - see[best], e)}; without the 3 biggest days {rate(see[0] - see[best], e, big)}")
print("\nBrier score after a curve made on other days, all places; how much better ours is than LightningCast, of 100 (deciding nothing)")
mid = np.arange(1001) / 1000
for o, ask in ((0, ASKS[0]), (1, ASKS[2])):
    err = np.zeros((3, len(days)))
    for j in range(3):
        for f in range(5):
            may = [i for i, d in enumerate(days) if T.apart(d, f)]
            a, y = (bins[j, o, h][:, may] @ w[may] for h in (0, 1))
            k = a > 0
            r = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(mid[k], y[k] / a[k], sample_weight=a[k]).predict(mid)
            for i, d in enumerate(days):
                if T.fold(d) == f:
                    A, Y = bins[j, o, 0, :, i], bins[j, o, 1, :, i]
                    err[j, i] = (Y * (1 - r) ** 2 + (A - Y) * r**2).sum()
    for j in (1, 2):
        print(f"  {ask}, against {NAMES[j]}: {100 * (1 - (err[0] @ w) / (err[j] @ w)):+.1f} [{', '.join(f'{100 * v:+.1f}' for v in C.between(1 - (err[0] @ W) / (err[j] @ W)))}]")
print("\nLightningCast's own word for its own question, at the place and within 10 km: said, came (no curve)")
for j in (1, 2):
    a, y = bins[j, 0, 0] @ w, bins[j, 0, 1] @ w
    z = np.minimum((mid * 10).astype(int), 9)
    print(f"  {NAMES[j]}: " + "; ".join(f"{100 * (a[z == b] @ mid[z == b]) / a[z == b].sum():.0f} -> {100 * y[z == b].sum() / a[z == b].sum():.0f}" for b in range(1, 10)))
