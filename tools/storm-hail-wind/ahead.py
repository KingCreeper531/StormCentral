"""
How far from the storms do reports fall?  python ahead.py <storms folder> <work> <list of days> [processes]

For information only: of 100 reports, how many have a living storm's outline within 0, 5, 10, 15 and 25 km at their minute; and those
between 5 and 15 km: how many lie ahead of that storm (within 45° of its motion), behind it, or beside it.
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import shapely

import outlines
import reports as R


def one(a):
    folder, work, day = a
    if not os.path.exists(f"{folder}/{day}.parquet"):
        return []
    D, q = outlines.Day(folder, day), R.reports(work)
    d, out = D.d, []
    q = q[q.day == day]
    if not len(q) or not len(d["t"]):
        return out
    order = np.argsort(d["t"], kind="stable")
    ts, shape = d["t"][order], R.shapes(D.ring)
    files = np.unique(ts)
    for r in q.itertuples():
        t = files[np.argmin(abs(files - r.t0))]
        if abs(t - r.t0) > 300:
            continue
        i = order[np.searchsorted(ts, t) : np.searchsorted(ts, t, side="right")]
        c = np.cos(np.radians(r.lat))
        y, x = (r.lat - d["lat"][i]) * 111.195, (r.lon - d["lon"][i]) * 111.195 * c
        near = np.hypot(x, y) < 40 + 1.5 * d["long"][i]
        if not near.any():
            out.append((r.kind, r.size, r.measured, 999.0, np.nan))
            continue
        i, x, y = i[near], x[near], y[near]
        km = 111.195 * shapely.distance(shapely.transform(shape[i], lambda z: z * [c, 1]), shapely.Point(r.lon * c, r.lat))
        j = int(np.argmin(km))
        e, n = d["east"][i[j]], -d["south"][i[j]]
        v = np.hypot(e, n)
        out.append((r.kind, r.size, r.measured, float(km[j]), float((x[j] * e + y[j] * n) / (np.hypot(x[j], y[j]) * v)) if v > 3 else np.nan))
    return out


if __name__ == "__main__":
    folder, work, listed = sys.argv[1:4]
    R.reports(work)
    with Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 2) as p:
        got = p.map(one, [(folder, work, d) for d in open(listed).read().split()], chunksize=2)
    q = pd.DataFrame([x for g in got for x in g], columns=["kind", "size", "measured", "km", "way"])
    print(sum(bool(g) for g in got), "days with reports")
    for name, m in {"hail 1 in and more": (q.kind == "hail") & (q["size"] >= 1), "wind, all": q.kind == "wind", "wind, measured 50 kt and more": (q.kind == "wind") & q.measured & (q["size"] >= 50)}.items():
        s = q[m]
        b = s[(s.km > 5) & (s.km <= 15)]
        print(f"{name}: {len(s)} reports; within 0/5/10/15/25 km of an outline {[round(100 * (s.km <= k).mean()) for k in (0.01, 5, 10, 15, 25)]} of 100; {len(b)} at 5 to 15 km: ahead {round(100 * (b.way > 0.707).mean())}, beside {round(100 * (abs(b.way) <= 0.707).mean())}, behind {round(100 * (b.way < -0.707).mean())}")
