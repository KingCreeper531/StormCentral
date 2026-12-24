"""
Where a tornado on the ground lies from the storm's place in path 1's table, by the storm's distance to its radar (older days only).

  python offset.py <work>      behind: km against the storm's motion; right: km to the right of it; and along the beam, away from the radar
"""
import sys

import numpy as np

import base as B
from storms import RADARS

if __name__ == "__main__":
    d, days = B.storms(sys.argv[1], "older")
    by = dict(tuple(d.groupby("day")))
    S = np.array(list(RADARS.values()))
    rows = []
    for q in B.tornadoes(sys.argv[1], days):
        if q["day"] not in by:
            continue
        g = by[q["day"]]
        t = g.t.to_numpy(float) - 40
        g, t = g[(t >= q["t0"]) & (t <= q["t1"])], t[(t >= q["t0"]) & (t <= q["t1"])]
        if not len(g):
            continue
        la, lo = B.O.truth.places(q, t)
        c = np.cos(np.radians(la))
        x, y = (lo - g.lon.to_numpy(float)) * 111.195 * c, (la - g.lat.to_numpy(float)) * 111.195
        far, v = np.hypot(x, y), np.hypot(g.east, g.north).to_numpy(float)
        ok = np.flatnonzero((far <= 20) & (v > 3))
        if not len(ok):
            continue
        # One vote a tornado: the nearest storm, the middle of its rows.
        s = g.storm.to_numpy()
        k = ok[s[ok] == s[ok[far[ok].argmin()]]]
        e, n = g.east.to_numpy(float)[k] / v[k], g.north.to_numpy(float)[k] / v[k]
        r = S[B.O.km(S[:, 0], S[:, 1], q["lat"], q["lon"]).argmin()]
        ex, ny = (q["lon"] - r[1]) * np.cos(np.radians(q["lat"])), q["lat"] - r[0]
        h = np.hypot(ex, ny)
        rows.append([B.O.day_of(q["t0"]), g.km_radar.to_numpy(float)[k].mean(), np.median(-(x[k] * e + y[k] * n)), np.median(x[k] * n - y[k] * e), np.median((x[k] * ex + y[k] * ny) / h), np.median(far[k])])
    day = np.array([r[0] for r in rows])
    a = np.array([r[1:] for r in rows], float)
    names, w = np.unique([np.datetime64(x).astype(int) // 5 for x in day], return_inverse=True)
    rng = np.random.default_rng(0)
    for lo, hi in ((0, 200), (0, 40), (40, 70), (70, 100), (100, 125), (125, 200)):
        m = (a[:, 0] >= lo) & (a[:, 0] < hi)
        boot = []
        for _ in range(1000):
            n = np.bincount(rng.integers(len(names), size=len(names)), minlength=len(names))[w[m]]
            boot.append(np.median(np.repeat(a[m], n, axis=0), axis=0))
        lo_, hi_ = np.percentile(boot, [5, 95], axis=0)
        z = np.median(a[m], 0)
        moved = np.hypot(a[m, 1] - 5, a[m, 2] - 3.7)
        print(f"{lo} to {hi} km: {m.sum()} tornadoes; " + "; ".join(f"{n} {z[i]:.1f} ({lo_[i]:.1f} to {hi_[i]:.1f})" for i, n in ((1, "behind"), (2, "right"), (3, "away from the radar"), (4, "distance"))) + f"; distance after moving 5 behind and 3.7 right {np.median(moved):.1f}")
