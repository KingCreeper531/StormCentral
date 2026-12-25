"""
The two open points that matter, chosen on 2011 to 2016 only: the size under which rain areas are taken out of the mask, and the second round of learning.

  python settle.py <table.parquet> <trees> <volumes at most> [fold]

Written before the first count (2026-12-25):
- Each of 2012 to 2016 left out in turn (2011, a few volumes, goes with 2012), two seeds. Everything is counted within the left-out year.
- Unit: a tornado's report point in a scan, the same ones for every way. One under 0.006, or without a row, is missed.
- Found at a fixed number of false automatic objects a volume: 0.40 and 0.064, about what the paper has at 50% and at 80%.
- The way with the highest mean of both over all folds and seeds is taken. If another is within the spread between seeds of it, the one nearer to the paper's
  wording is taken: two rounds before all points; for the size there is no wording.
"""
import sys

import numpy as np
import pandas as pd

from learn import Model, parts, published
from recipe import SIZES, TABLE2

FALSE = (0.40, 0.064)


def at_size(d, size):
    """The table as it is under one size of the mask."""
    k = ((d["sizes"].to_numpy() >> SIZES.index(size)) & 1).astype(bool)
    return d[k | (d.src == "report")].assign(auto=lambda x: k[k | (d.src == "report").to_numpy()]).reset_index(drop=True)


def everything(d, trees, seed):
    one, two = parts(d)
    return Model(TABLE2, trees, random_state=seed).fit(d[one | two])


WAYS = {"two rounds": lambda d, t, s: published(d, t, t // 2, s)[0], "all points": everything}


def found(te, p, volumes):
    p = np.where(te.shear.to_numpy() < 0.006, 0, p)
    no, yes = ((te.y == 0) & te.auto).to_numpy(), ((te.src == "report") & (te.rkind == 0)).to_numpy()
    q = -np.sort(-p[no])
    return [100 * float((p[yes] > q[min(len(q) - 1, int(f * volumes))]).mean()) for f in FALSE]


if __name__ == "__main__":
    d = pd.read_parquet(sys.argv[1])
    trees, most = int(sys.argv[2]), int(sys.argv[3])
    keys = np.random.default_rng(1).permutation(np.sort(d.key.unique()))[:most]
    d = d[d.key.isin(set(keys))].reset_index(drop=True)
    year = np.maximum(d.day.str[:4].astype(int), 2012)
    print(len(keys), "volumes", int(((d.src == "report") & (d.rkind == 0)).sum()), "tornado points", flush=True)
    folds = [int(sys.argv[4])] if len(sys.argv) > 4 else range(2012, 2017)
    for size in SIZES:
        x = at_size(d, size)
        y = np.maximum(x.day.str[:4].astype(int), 2012)
        for name, learn in WAYS.items():
            r = np.array([[found(x[y == f], learn(x[y != f].reset_index(drop=True), trees, s)(x[y == f]), d.key[year == f].nunique()) for f in folds] for s in (1, 2)])
            m = r.mean((0, 1))
            print(f"{size:4d} km2, {name}: found {m[0]:.1f} and {m[1]:.1f}, mean {m.mean():.2f}; seeds {r.mean((1, 2)).round(2)}; folds {r.mean((0, 2)).round(1)}; objects a volume {x.auto.sum() / d.key.nunique():.2f}", flush=True)
