"""
The gate: of two storms with the same chance of "net-line", one with a tornado and one without, how often has the one with the tornado the higher value?

  python gate.py <newer-days.parquet> <days.txt> <past.parquet> <judge's work folder>
"""
import os
import sys

import numpy as np
import pandas as pd

import past as P

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tornado-proof"))
import prepare  # noqa: E402

DRAWS, STEPS, FROM = 10000, 20, 0.03


def weights(days, seed=1):
    """How often each day comes up when blocks of 5 days in a row are drawn again."""
    b = np.array([pd.Timestamp(x).toordinal() // 5 for x in days])
    names, which = np.unique(b, return_inverse=True)
    return np.random.default_rng(seed).multinomial(len(names), np.full(len(names), 1 / len(names)), DRAWS)[:, which].astype(float).T


def pairs(v, p, y, day, n):
    """Per day: sum over its right rows of the share of wrong rows of the same step (all days) with a lower value, ties half; and how many right rows."""
    cut = np.unique(np.quantile(p[y], np.linspace(0, 1, STEPS + 1)[1:-1]))
    s = np.searchsorted(cut, p)
    num, den = np.zeros(n), np.zeros(n)
    for k in range(len(cut) + 1):
        a, b = (s == k) & y, (s == k) & ~y
        if a.any() and b.any():
            w = np.sort(v[b])
            np.add.at(num, day[a], (np.searchsorted(w, v[a]) + np.searchsorted(w, v[a], side="right")) / 2 / len(w))
            np.add.at(den, day[a], 1)
    return num, den


def share(num, den, W):
    x = (num @ W) / np.maximum(den @ W, 1)
    return num.sum() / den.sum(), *np.percentile(x, [0.5, 5, 95, 99.5])


if __name__ == "__main__":
    path, listed, joined, work = sys.argv[1:]
    days = open(listed).read().split()
    d = P.table(path, days).join(pd.read_parquet(joined))
    truth = pd.read_parquet(path, columns=["right", "minutes"]).loc[d.index]
    day, y, p = pd.Categorical(d.day, categories=days).codes, truth.right.to_numpy(), d.second.to_numpy(float)
    begun = y & (truth.minutes.to_numpy() <= 0)
    tor = pd.Series([q["day"] for q in prepare.tornadoes(work)]).value_counts()
    three = np.argsort([-tor.get(x, 0) for x in days], kind="stable")[:3]
    W = weights(days)
    print("most tornadoes on", [days[i] for i in three])
    main = p >= FROM
    for title, keep in ((f"chance {FROM} or more (decides)", main), ("the same, tornado not begun", main & ~begun), ("all rows", np.ones(len(d), bool))):
        print(f"\n{title}: {keep.sum()} rows, {y[keep].sum()} right")
        for c in P.A + P.B + P.C:
            v = d[c].to_numpy(float)
            num, den = pairs(v[keep], p[keep], y[keep], day[keep], len(days))
            m, a, b, e, f = share(num, den, W)
            q = keep & ~np.isin(day, three)
            n2, d2 = pairs(v[q], p[q], y[q], day[q], len(days))
            rest = n2.sum() / d2.sum()
            passed = (a > 0.5 and rest >= 0.52) or (f < 0.5 and rest <= 0.48)
            print(f"  {c:9s} {m:.3f}  90% {b:.3f} to {e:.3f}  99% {a:.3f} to {f:.3f}  without three days {rest:.3f}  above zero in {100 * (v[keep & y] > 0).mean():.0f} / {100 * (v[keep & ~y] > 0).mean():.0f} of 100 right / wrong rows{'  PASSES' if passed else ''}")
