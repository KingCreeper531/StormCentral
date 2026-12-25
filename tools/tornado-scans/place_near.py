"""
Added after the count, decides nothing: while a tornado is on the ground, how far is it from today's place and from the measured rotation?

  python place_near.py <work> <folder> <days.txt>
"""
import sys

import numpy as np
import pandas as pd

import place_count as C

work, folder, listed = sys.argv[1:]
days = sorted(open(listed).read().split())
tor = C.J.prepare.tornadoes(work)
d = pd.read_parquet(f"{folder}/rows.parquet")
ls = C.looks(folder)
got = {}
for k, g in d[~d.other].groupby("day"):
    b = C.J.prepare.run.begins(k)
    near = [z for z in tor if z["t1"] > b - 7200 and z["t0"] < b + 93600]
    p = C.J.path(near)
    for x in g.to_dict("records"):
        m = np.flatnonzero(np.abs(p[0] - x["t"]) <= 30)
        if not len(m):
            continue
        r = np.hypot(*C.between(x["elat"], x["elon"], p[1][m], p[2][m]))
        i = r.argmin()
        z = C.seen(x, ls.get((k, x["storm"]), []))
        q = C.near(x, z[0], 10, 15) if z and r[i] <= 15 else None
        if q:
            got.setdefault(near[p[3][m[i]]]["id"], []).append((r[i], np.hypot(*C.between(q[0], q[1], p[1][m[i]], p[2][m[i]]))))
a = np.array([np.median(v, 0) for v in got.values()])
print(f"{len(a)} tornadoes on the ground with a rotation in the scan, each once: middle distance from today's place {np.median(a[:, 0]):.1f} km, from the rotation {np.median(a[:, 1]):.1f} km")
for km in (2, 5, 10):
    print(f"  within {km} km: today's place {100 * np.mean(a[:, 0] <= km):.0f} of 100, the rotation {100 * np.mean(a[:, 1] <= km):.0f}")
