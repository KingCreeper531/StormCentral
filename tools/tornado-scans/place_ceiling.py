"""
The ceiling on the learning days: every mark put where it meets a tornado, if one lies within so many km. It knows the future.

  python place_ceiling.py <work> <rows.parquet> <days.txt>
"""
import sys

import numpy as np
import pandas as pd

import place_count as C

work, table, listed = sys.argv[1:]
days = sorted(open(listed).read().split())
C.J.prepare.sources(work, days)
tor = C.J.prepare.tornadoes(work)
d = pd.read_parquet(table)
d = d[~d.other].assign(id=lambda q: q.storm.astype(str)).reset_index(drop=True)
d["t"] = d.t.astype(float)
truth = {}
for k in days:
    b = C.J.prepare.run.begins(k)
    near = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
    truth[k] = C.J.path(near), near
lat, lon, far = d.elat.to_numpy().copy(), d.elon.to_numpy().copy(), np.full(len(d), np.inf)
for i, x in enumerate(d.itertuples()):
    p = truth[x.day][0]
    a, b = np.searchsorted(p[0], x.t - C.J.BEFORE), np.searchsorted(p[0], x.t + C.J.AFTER, side="right")
    if a == b:
        continue
    s = (p[0][a:b] - x.t) / 1000
    la, lo = C.moved(p[1][a:b], p[2][a:b], -x.east * s, -x.north * s)
    r = np.hypot(*C.between(x.elat, x.elon, la, lo))
    m = r.argmin()
    lat[i], lon[i], far[i] = la[m], lo[m], r[m]
base = None
for km in (0, 12, 15, 20, 25):
    use = far <= km
    n = C.count(d.assign(lat=np.where(use, lat, d.elat), lon=np.where(use, lon, d.elon)), days, truth)
    base = n if base is None else base
    e = n - base
    print(f"moved to the tornado if within {km} km: {int(n[0].sum())} marks, right {int(n[1].sum())} ({int(e[1].sum()):+d}: {100 * e[1].sum() / base[0].sum():.1f} on 100 marks, {100 * e[1].sum() / base[1].sum():.1f} of 100 of today's right ones), to come {int(e[2].sum()):+d}")
