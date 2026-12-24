"""
The gate: in how many of 100 pairs of the same chance has the storm with the tornado the number that was expected of it?

  python gate.py <jobs.parquet> <numbers.parquet>
"""
import datetime as dt
import sys

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

WAY = dict(depth=1, depth_change=1, mid=1, vrot_change=1, tilt=-1, column=1, column_change=1, overhang=1, cross=1, top_div=1)
DRAWS = 10_000


def won(v, d):
    """Per set: share of its quiet storms that the tornado storm beats (a tie is half), and whether it could be compared."""
    s, w = [], []
    for _, g in d.assign(v=v).groupby("set"):
        a, b = g.v[g.tornado].to_numpy(), g.v[~g.tornado].dropna().to_numpy()
        if len(b) and np.isfinite(a[0]):
            s.append(((a[0] > b).mean() + (a[0] == b).mean() / 2))
            w.append(g.day[g.tornado].iloc[0])
    return np.array(s), np.array(w)


def ranges(s, day, seed=1):
    b = np.array([dt.date.fromisoformat(str(x)).toordinal() // 5 for x in day])
    u, k = np.unique(b, return_inverse=True)
    W = np.random.default_rng(seed).multinomial(len(u), np.full(len(u), 1 / len(u)), DRAWS)
    a, n = W @ np.bincount(k, s), W @ np.bincount(k)
    return 100 * np.percentile(a / np.maximum(n, 1), [0.5, 5, 95, 99.5])


def line(name, s, day):
    r = ranges(s, day)
    big = pd.Series(day).value_counts().index[:3]
    rest = ~np.isin(day, big)
    print(f"{name:34s} {100 * s.mean():5.1f}  90% {r[1]:.1f} to {r[2]:.1f}  99% {r[0]:.1f} to {r[3]:.1f}  sets {len(s)}  without the 3 biggest days {100 * s[rest].mean():.1f}")


def held_out(x, d):
    """Chance of a tornado from a line learned on the other folds (blocks of 14 days, 3 days clear)."""
    n = np.array([dt.date.fromisoformat(str(a)).toordinal() for a in d.day])
    f = n // 14 % 5
    out = np.full(len(d), np.nan)
    y = d.tornado.to_numpy()
    for j in range(5):
        near = np.zeros(len(d), bool)
        for k in range(-3, 4):
            near |= (n + k) // 14 % 5 == j
        a, b = x[~near], x[f == j]
        m, s = np.nanmean(a, 0), np.nanstd(a, 0) + 1e-9
        g = lambda q: np.nan_to_num((q - m) / s)
        out[f == j] = LogisticRegression(alpha=10, max_iter=1000).fit(g(a), y[~near]).decision_function(g(b))
    return out


if __name__ == "__main__":
    d = pd.read_parquet(sys.argv[1]).drop(columns=["km"]).merge(pd.read_parquet(sys.argv[2]), on="name")
    print(len(d), "storms,", int(d.cuts.notna().sum()), "read,", d.set.nunique(), "sets\n")
    print("of 100 pairs won by the tornado storm (50 says nothing)")
    for c, w in WAY.items():
        line(c, *won(w * d[c], d))
    x = d[list(WAY)].astype(float).to_numpy().copy()
    for i, c in enumerate(WAY):
        if c in ("column", "overhang"):
            x[:, i] = np.log1p(x[:, i])
    base = d[["z", "net_place", "vrot_place"]].astype(float).to_numpy()
    d["a"], d["b"] = held_out(base, d), held_out(np.c_[base, x], d)
    print("\nheld out, learned on the other folds")
    line("chance, network, low rotation", *won(d.a, d))
    line("the same and the ten", *won(d.b, d))
    (sa, w), (sb, _) = won(d.a, d), won(d.b, d)
    r = ranges(sb - sa, w)
    big = ~np.isin(w, pd.Series(w).value_counts().index[:3])
    print(f"  what the ten add: {100 * (sb - sa).mean():+.1f}  90% {r[1]:+.1f} to {r[2]:+.1f}  99% {r[0]:+.1f} to {r[3]:+.1f}  without the 3 biggest days {100 * (sb - sa)[big].mean():+.1f}")
    print("\nchecks that decide nothing")
    for c in ("z", "low", "km", "cuts", "zero"):
        line(c, *won(d[c], d))
    early = d[d.tornado & (d.minutes >= 10)].set
    e = d[d.set.isin(early)]
    print(f"\nonly tornadoes still 10 minutes or more away ({len(early)} sets), decides nothing")
    for c, w in WAY.items():
        line(c, *won(w * e[c], e))
    line("chance, network, low rotation", *won(e.a, e))
    line("the same and the ten", *won(e.b, e))
    print("\nmeasured, of 100: tornado storms / quiet ones; middle value of each")
    for c in WAY:
        a, b = d[c][d.tornado], d[c][~d.tornado]
        print(f"  {c:14s} {100 * a.notna().mean():.0f} / {100 * b.notna().mean():.0f}   {a.median():.2f} / {b.median():.2f}")
