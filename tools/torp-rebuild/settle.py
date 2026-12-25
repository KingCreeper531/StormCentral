"""
The two open points that matter, chosen on 2011 to 2016 only: the size under which rain areas are taken out of the mask, and the second round of learning.

  python settle.py <table.parquet> <trees> <volumes at most> [fold]

Written before the first count (2026-12-25):
- Each of 2012 to 2016 left out in turn (2011, a few volumes, goes with 2012), two seeds. Everything is counted within the left-out year.
- Unit: a tornado's report point in a scan, the same ones for every way. One under 0.006, or without a row, is missed.
- **The one number that decides** (agreed with the keeper before the count): of 100 of these points, how many are found at the lowest level at which still 70 of
  100 of the objects said are right (all kinds of objects, in the mix as it is, which is the paper's).
- Shown beside it: found at 0.40 and at 0.064 false automatic objects a volume, about what the paper has at 50% and at 80%, and the area.
- The way with the highest mean over all folds and seeds is taken. If another is within the spread between seeds of it, the one nearer to the paper's wording is
  taken: two rounds before all points. For the mask there is no wording; there the smaller cut is taken.
- The masks: areas under a size taken out; and "clean", the paper's quality-controlled reflectivity in short: an object goes if three quarters of the gates within
  2.5 km have a correlation coefficient under 0.85 and the middle one has under 30 dBZ (insects, clutter; debris has a low coefficient too, but a strong echo).
  With each: how many of the tornado points over 0.006 still have their automatic object, and the same for EF2 and stronger. If "clean" costs more of those
  than the other masks do, it is left out whatever the number says (the keeper's condition).
- Learning from all points isn't an open point but a departure from the paper. If it is chosen, both ways are tested, and every sentence says "with one change".
"""
import sys

import numpy as np
import pandas as pd

from learn import Model, auc, parts, published
from recipe import SIZES, TABLE2

FALSE = (0.40, 0.064)


MASKS = {"0": (0, False), "10": (10, False), "50": (50, False), "200": (200, False), "0 clean": (0, True), "50 clean": (50, True)}


def at_mask(d, name):
    """The table as it is under one mask."""
    size, clean = MASKS[name]
    k = ((d["sizes"].to_numpy() >> SIZES.index(size)) & 1).astype(bool)
    if clean:
        k &= ~((d.RHO_val_p75.to_numpy() < 0.85) & (d.REF_val_med.to_numpy() < 30))
    rep = (d.src == "report").to_numpy()
    return d[k | rep].assign(auto=k[k | rep]).reset_index(drop=True)


def everything(d, trees, seed):
    one, two = parts(d)
    return Model(TABLE2, trees, random_state=seed).fit(d[one | two])


WAYS = {"two rounds": lambda d, t, s: published(d, t, t // 2, s)[0], "all points": everything}


def found(te, p, volumes):
    p = np.where(te.shear.to_numpy() < 0.006, 0, p)
    yes = ((te.src == "report") & (te.rkind == 0)).to_numpy()
    use = (te.y >= 0).to_numpy()
    o = np.argsort(-p[use], kind="stable")
    y = te.y.to_numpy()[use][o]
    right = np.cumsum(y) / np.arange(1, len(y) + 1)
    # Not from the first few objects, where the share jumps about.
    ok = np.nonzero((right >= 0.7) & (np.arange(len(y)) >= 20))[0]
    out = [100 * float((p[yes] >= p[use][o][ok[-1]]).mean()) if len(ok) else 0.0]
    q = -np.sort(-p[((te.y == 0) & te.auto).to_numpy()])
    return out + [100 * float((p[yes] > q[min(len(q) - 1, int(f * volumes))]).mean()) for f in FALSE] + [100 * auc(te.y.to_numpy()[use], p[use], np.ones(use.sum()))]


if __name__ == "__main__":
    d = pd.read_parquet(sys.argv[1])
    trees, most = int(sys.argv[2]), int(sys.argv[3])
    keys = np.random.default_rng(1).permutation(np.sort(d.key.unique()))[:most]
    d = d[d.key.isin(set(keys))].reset_index(drop=True)
    year = np.maximum(d.day.str[:4].astype(int), 2012)
    print(len(keys), "volumes", int(((d.src == "report") & (d.rkind == 0)).sum()), "tornado points", flush=True)
    folds = [int(sys.argv[4])] if len(sys.argv) > 4 else range(2012, 2017)
    for mask in MASKS:
        x = at_mask(d, mask)
        y = np.maximum(x.day.str[:4].astype(int), 2012)
        t = (x.src == "report") & (x.rkind == 0) & (x.shear >= 0.006)
        print(f"-- mask {mask}: {x.auto.sum() / d.key.nunique():.2f} automatic objects a volume; {100 * x.auto[t].mean():.1f} of 100 tornado points over 0.006 are one themselves, of EF2 and more {100 * x.auto[t & (x.ef >= 2)].mean():.1f} ({int((t & (x.ef >= 2)).sum())})", flush=True)
        for name, learn in WAYS.items():
            r = np.array([[found(x[y == f], learn(x[y != f].reset_index(drop=True), trees, s)(x[y == f]), d.key[year == f].nunique()) for f in folds] for s in (1, 2)])
            m = r.mean((0, 1))
            print(f"{mask:8s} {name:10s} found where 70 are right {m[0]:.1f}, seeds {r[:, :, 0].mean(1).round(1)}, folds {r[:, :, 0].mean(0).round(1)}; at the false numbers {m[1]:.1f} {m[2]:.1f}; area {m[3] / 100:.3f}", flush=True)
