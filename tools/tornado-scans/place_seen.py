"""
The earlier stop of MARK-PLACE.md: of today's marks with a tornado in the right minutes within 15 km, how many have a measured rotation?

  python place_seen.py <work> <folder> <days.txt>
"""
import sys

import numpy as np
import pandas as pd

import place_count as C

work, folder, listed = sys.argv[1:]
days = sorted(open(listed).read().split())
tor = C.J.prepare.tornadoes(work)
d = pd.read_parquet(f"{folder}/rows.parquet")
d = d[~d.other].assign(id=lambda q: q.storm.astype(str), t=lambda q: q.t.astype(float))
ls = C.looks(folder)
q = {k: g.sort_values(["t", "score", "id"], ascending=[True, False, True], kind="stable") for k, g in d.assign(lat=d.elat, lon=d.elon).groupby("day")}
Q, begin = {k: C.J.table(g) for k, g in q.items()}, {k: C.J.prepare.run.begins(k) for k in q}
got = lambda h: [(k, i) for k, x in Q.items() for i in C.J.marks(x, h) if begin[k] <= x[0][i] < begin[k] + 86400]
v = np.unique(d.score)
lo, hi = 0, len(v) - 1
while hi - lo > 1:
    m = (lo + hi) // 2
    lo, hi = (m, hi) if len(got(v[m])) > C.GOAL * len(days) else (lo, m)
marks = got(v[hi])
n = scan = seen = 0
for k, i in marks:
    x = q[k].iloc[i].to_dict()
    p = C.J.path([z for z in tor if z["t1"] > begin[k] - 7200 and z["t0"] < begin[k] + 93600])
    a, b = np.searchsorted(p[0], x["t"] - C.J.BEFORE), np.searchsorted(p[0], x["t"] + C.J.AFTER, side="right")
    if a == b:
        continue
    s = (p[0][a:b] - x["t"]) / 1000
    if np.hypot(*C.between(x["elat"], x["elon"], *C.moved(p[1][a:b], p[2][a:b], -x["east"] * s, -x["north"] * s))).min() > 15:
        continue
    n += 1
    z = C.seen(x, ls.get((k, x["storm"]), []))
    scan += bool(z)
    seen += bool(z) and C.near(x, z[0], 10, 15) is not None
print(f"{len(marks)} marks; with a tornado within 15 km {n}; of these with a scan {scan}, with a rotation of 10 m/s or more {seen} = {100 * seen / n:.0f} of 100")
print("go on" if seen >= n / 2 else "STOP: fewer than half")
