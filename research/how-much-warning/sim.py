"""
Made-up warnings on the real list of tornadoes: how wide are the ranges, how often is something called clear that isn't there, and what can be found.
No real warning is read.  python sim.py <folder> <runs>
Each tornado's warning follows the luck of its five days (alike as strongly as in the December count, about 0.07) and of its year (3 points, or none).
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy.stats import norm

import count as C

t = pd.read_pickle(f"{sys.argv[1]}/tornadoes.pkl")
D = np.maximum(t.minutes_long.to_numpy(), 0)
u, block = np.unique(t.block, return_inverse=True)
cell = t.strength.to_numpy()
FIN = {}


def ready(n):
    for w in ("AB", "C"):
        FIN[w] = C.draws(t.block.to_numpy(), None if w == "AB" else True, n)


def one(arg):
    seed, years, put, points = arg
    r = np.random.default_rng(seed)
    g = {"A": t.light == "night", "B": t.ring >= 2, "C1": t.year >= 2012, "C2": np.clip((t.year - 2012) / 10, 0, None)}.get(put, 0)
    miss = 0.57 - 0.05 * np.minimum(cell, 3) + points / 100 * np.asarray(g, float) + r.normal(0, years / 100, 15)[t.year - 2008]
    z = np.sqrt(0.16) * r.normal(size=len(u))[block] + np.sqrt(0.84) * r.normal(size=len(t))  # 0.16 on the hidden scale is about 0.1 for yes and no
    under = z < norm.ppf(np.clip(miss, 0.01, 0.99))
    at = np.where(under, r.choice([-1, 2], len(t), p=[0.82, 0.18]), 5 + r.gamma(1.5, 9, len(t)))
    # along the way: the same warning holds, half of the unwarned get one on the way; points spread evenly over the time on the ground
    f = np.linspace(0, 1, 6)[:, None] * D
    late = np.where(r.random(len(t)) < 0.5, r.uniform(0, 20, len(t)), 1e9)
    l = np.where(at >= 0, at + f, np.where(f - late >= 1, f - late, -1))
    y = dict(under5=100 * (l < 5).mean(0), minutes=np.clip(l, 0, 60).mean(0), start=100.0 * (at < 5))
    out = {}
    for what in ("A", "B", "C1", "C2"):
        W, k = FIN["AB" if what in "AB" else "C"]
        for o in ("under5", "minutes"):
            d = C.number(t, y[o], what, W, k)
            lo, hi = C.span(d, C.MAIN)
            yr = C.yearly(t, y[o], what)[:2] if what[0] == "C" else None
            days = lo > 0 or hi < 0
            out[what, o] = d[0], (hi - lo) / 2, days, days and (yr is None or yr[0] > 0 or yr[1] < 0), (yr[1] - yr[0]) / 2 if yr else np.nan
    return out


if __name__ == "__main__":
    n = int(sys.argv[2])
    same = pd.Series(100.0 * (np.random.default_rng(0).random(len(t)) < 0.5))
    ready(1500)
    with Pool(4) as pool:
        for years, put, points in ((0, "", 0), (3, "", 0), (3, "A", 5), (3, "A", 10), (3, "C1", 15), (3, "C2", 5), (3, "C2", 10)):
            R = pool.map(one, [(s, years, put, points) for s in range(n)])
            print(f"\nyears differ by {years} points; put in: {put or 'nothing'} {points}")
            for k in R[0]:
                if put and k[0] != put:
                    continue
                v = np.array([x[k] for x in R], float)
                print(f"  {k[0]:2s} {k[1]:8s} found {v[:, 0].mean():+6.2f}, half a 99.4% range {v[:, 1].mean():5.2f}" + (f", with years as unit {v[:, 4].mean():5.2f}" if k[0][0] == "C" else "") + f"; leaves out zero by days {100 * v[:, 2].mean():5.1f} of 100, by days and years {100 * v[:, 3].mean():5.1f}")
