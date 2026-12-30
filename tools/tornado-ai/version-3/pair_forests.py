"""
The ten forests of RULE.md, part 4: the radar-only first step (radar-only/first.py: its rows, draw, trees and setting, unchanged), each learned without
two folds and the days within 3 days of either. A row of fold g that teaches the network of fold f gets the chance of the forest without f and g.

  RADAR=<checkout of radar-only>/tools/radar-only python pair_forests.py <work with events/> <rows> <chances of first.py> <out>

Out: <day>.parquet: row, first (without its own fold, as in the lists), f0..f4 (without its own fold and that one; for its own fold: `first`), rows from 0.01 on.
Uses the tornadoes of `teach` to learn, shows nothing but counts of days. Starts again where it stopped.
"""
import os
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd

sys.path.insert(0, os.environ["RADAR"])
import rows as R
import stand_in as S
import which_days as D
import train as T

if __name__ == "__main__":
    work, folder, first, out = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    days, a = D.may_know(D.TEACH), time.time()
    tor = D.tornadoes(work)
    b = {d: S.J.prepare.run.begins(d) for d in days}
    with Pool(4) as p:
        d = pd.concat(p.map(S.label, [(f"{folder}/{x}.parquet", [q for q in tor if q["t1"] > b[x] - 7200 and q["t0"] < b[x] + 93600]) for x in days], chunksize=8), ignore_index=True)
    X, y, day = d[R.C].to_numpy(np.float32), d.y.to_numpy(bool), d.day.to_numpy()
    t, begin = d.t.to_numpy(), d.day.map(b).to_numpy()
    del d
    codes, names = pd.factorize(day)
    draw = np.zeros(len(y), bool)
    for i, x in enumerate(names):
        k = np.flatnonzero(codes == i)
        draw[k] = np.random.default_rng([0, T.dt.date.fromisoformat(x).toordinal()]).random(len(k)) < 0.5
    draw &= (t >= begin) & (t < begin + 86400)
    fold = np.array([T.fold(x) for x in names])[codes]
    away = np.array([[T.apart(x, f) for f in range(5)] for x in names])[codes]
    own = np.concatenate([np.load(f"{first}/{x}.npy") for x in names])
    assert len(own) == len(y)
    got = np.repeat(own[:, None], 5, 1)
    for f in range(5):
        for g in range(f):
            to = f"{out}/{g}{f}.npy"
            k = (fold == f) | (fold == g)
            if not os.path.exists(to):
                q = draw & away[:, f] & away[:, g]
                np.save(to, T.trees(X[q], y[q], R.C).predict(X[k], num_threads=4).astype(np.float32))
            p = np.load(to)
            z = np.flatnonzero(k)
            of = fold[z] == f
            got[z[of], g], got[z[~of], f] = p[of], p[~of]
            print("without", g, f, round(time.time() - a), "s", flush=True)
    for i, x in enumerate(names):
        k = codes == i
        r = np.flatnonzero(own[k] >= 0.01)
        pd.DataFrame({"row": r, "first": own[k][r], **{f"f{f}": got[k][r, f] for f in range(5)}}).to_parquet(f"{out}/{x}.parquet", index=False)
    print("done", len(names), "days", flush=True)
