#!/usr/bin/env python3
"""
At the same chance of this path: how often does a tornado follow where a warning was in effect, and where none was?
Explains only; a warning is never an input.   python warned.py <work> <tornado-tables folder> <list of days>
"""
import glob, os, pickle, sys

import numpy as np
import pandas as pd

work, tables, listed = sys.argv[1:4]
days = sorted(open(listed).read().split())
q = pd.concat([pd.read_parquet(f, filters=[("blend", ">=", 0.04)]) for f in sorted(glob.glob(f"{tables}/open-days/places-*.parquet"))], ignore_index=True)
q = q[q.day.astype(str).isin(set(days))]
tor = pickle.load(open(f"{work}/tornadoes-2020-2025.pkl", "rb"))
t0, ef, la, lo = (np.array([x[k] for x in tor], float) for k in ("t0", "ef", "lat", "lon"))
ahead = (q.right & q.minutes_to_it.between(3, 30)).to_numpy()
strong = np.zeros(len(q), bool)
for i in np.flatnonzero(ahead):
    r = q.iloc[i]
    k = (abs(t0 - r.time - 60 * r.minutes_to_it) < 45) & (abs(la - r.lat) < 1) & (abs(lo - r.lon) < 1.3)
    strong[i] = (ef[k] >= 2).any()
q = q.assign(ahead=ahead, strong=strong, block=pd.to_datetime(q.day.astype(str)).map(lambda d: d.toordinal() // 5))
q = q[ahead | ~q.right.to_numpy(bool)]  # without those already on the ground
early = np.zeros(len(q), bool)  # another tornado within 40 km in the 2 hours before: the storm was known
when, y, x = (q[c].to_numpy(float) for c in ("time", "lat", "lon"))
for a in range(len(t0)):
    k = np.flatnonzero((when > t0[a]) & (when <= t0[a] + 7200) & (abs(y - la[a]) < 0.4))
    early[k] |= np.hypot((y[k] - la[a]) * 111.195, (x[k] - lo[a]) * 111.195 * np.cos(np.radians(la[a]))) <= 40
rng = np.random.default_rng(0)
print("of 100 places, a tornado beginning 3 to 30 minutes later (90%, blocks of 5 days)")
for a, b, only in ((0.04, 0.1, 0), (0.1, 0.2, 0), (0.2, 0.4, 0), (0.04, 0.1, 1), (0.1, 0.2, 1), (0.2, 0.4, 1)):
    g = q[(q.blend >= a) & (q.blend < b) & ~(early & bool(only))]
    if only and a == 0.04:
        print("without places that had another tornado within 40 km in the 2 hours before:")
    for what in ("ahead", "strong"):
        s = g.groupby(["block", "warning_here"])[what].agg(["sum", "size"]).unstack(fill_value=0)
        n, m = s["sum"].to_numpy(float), s["size"].to_numpy(float)
        d = rng.multinomial(len(n), np.full(len(n), 1 / len(n)), 5000)
        x = (d @ n) / np.maximum(d @ m, 1)
        f = x[:, 1] / np.maximum(x[:, 0], 1e-9)
        w = 100 * n.sum(0) / m.sum(0)
        print(f"  chance {a} to {b}, {'any' if what == 'ahead' else 'EF2+':5s} not warned {w[0]:5.2f}, warned {w[1]:5.2f}: {w[1] / w[0]:.1f} times [{np.percentile(f, 5):.1f} to {np.percentile(f, 95):.1f}]; {int(m.sum(0)[0])} and {int(m.sum(0)[1])} places")
