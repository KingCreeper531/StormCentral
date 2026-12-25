#!/usr/bin/env python3
"""Looked at after the count, deciding nothing:  python after.py <answers.csv> <key.csv> <list.csv> <the join's counted folder>"""
import sys

import numpy as np
import pandas as pd

sys.argv, args = [sys.argv[0], *sys.argv[1:3]], sys.argv[1:]
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import contextlib, io

with contextlib.redirect_stdout(io.StringIO()):
    from count import a, won
KM = 111.195
r = np.random.default_rng(0)


def pairs(name, x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    d = [won(r.choice(x, len(x)), r.choice(y, len(y))) for _ in range(5000)]
    print(f"{name:66s} {won(x, y):5.1f}  90% [{np.percentile(d, 5):.0f} to {np.percentile(d, 95):.0f}]  {len(x)} and {len(y)}")


o, t = a[a.kind == "ordinary"], a[a.kind == "tornado"]
pairs("ordinary storms only: warned against not warned, the eyes", o.chance[o.warned], o.chance[~o.warned])
pairs("the same, this path's chance", o.best[o.warned], o.best[~o.warned])
for c in ("couplet", "trend", "hook", "inflow", "depth", "spectrum", "against"):
    if c in a:
        pairs(f"{c}: tornado against warned ordinary", t[c], o[c][o.warned])
l = pd.read_csv(args[2])
end = (pd.to_datetime(l.scans_to_utc) - pd.Timestamp(0)).dt.total_seconds()
for f, name in (("one", "path 1"), ("line", "the join")):
    q = pd.read_parquet(f"{args[3]}/{f}.parquet")
    v = []
    for s, e in zip(l.itertuples(), end + 60):
        k = q[(q.t > e - 1800) & (q.t <= e)]
        w = e - k.t.to_numpy()
        y = (k.lat - s.lat) * KM + k.north * w / 1000
        x = (k.lon - s.lon) * KM * np.cos(np.radians(s.lat)) + k.east * w / 1000
        v.append(k.score[np.hypot(x, y) <= 10].max())
    v = a.number.map(dict(zip(l.number, v))).fillna(0.1)  # under 0.2 nothing is stored: all equal
    print(f"{name}: a chance of 0.2 or more at {int((v[a.kind == 'tornado'] >= 0.2).sum())} of 16 and {int((v[a.kind == 'ordinary'] >= 0.2).sum())} of 32")
    pairs(f"  {name}'s highest chance in the half hour, tornado against ordinary", v[a.kind == "tornado"], v[a.kind == "ordinary"])
    pairs("  against the warned ones", v[a.kind == "tornado"], v[(a.kind == "ordinary") & a.warned])
x, y = (o[o.warned], o[~o.warned]), (t[t.warned], t[~t.warned])
pairs("warned at the last scan, both kinds", y[0].chance, x[0].chance)
pairs("not warned at the last scan, both kinds", y[1].chance, x[1].chance)


def within(c, seed=None):
    s = np.random.default_rng(seed)
    n = m = 0
    for u, v in zip(y, x):
        u, v = u[c].to_numpy(float), v[c].to_numpy(float)
        if seed is not None:
            u, v = s.choice(u, len(u)), s.choice(v, len(v))
        n, m = n + won(u, v) * len(u) * len(v), m + len(u) * len(v)
    return n / m


d = [within("chance", k) for k in range(5000)]
print(f"pairs within each of these two groups only: {within('chance'):.1f}  90% [{np.percentile(d, 5):.0f} to {np.percentile(d, 95):.0f}]")
