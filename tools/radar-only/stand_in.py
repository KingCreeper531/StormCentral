"""
A throwaway first step for the trial only, so that about the right storms get a look: trees on the list columns, learned on `teach`.
The real one is made in the usual five folds, 3 days clear, after the trial.  python stand_in.py <work with events/> <rows> <days.txt> <out>
"""
import json
import os
import sys
import types

import lightgbm as lgb
import numpy as np
import pandas as pd

import rows as R
import chains
import which_days as D
from multiprocessing import Pool
import importlib.util

s = importlib.util.spec_from_file_location("proof_judge", os.path.join(D.HERE, "..", "tornado-proof", "judge.py"))
sys.path.append(os.path.join(D.HERE, "..", "tornado-proof"))
J = importlib.util.module_from_spec(s)
s.loader.exec_module(J)
P = dict(objective="binary", learning_rate=0.05, num_leaves=15, min_child_samples=300, feature_fraction=0.5, verbose=-1, num_threads=4)


def label(a):
    f, tor = a
    d = pd.read_parquet(f)
    if not len(d):
        return d.assign(y=False)
    d = J.at_tornado(d)
    return d.assign(y=chains.right(tor, d.t.to_numpy() + R.CALC_S, *(d[c].to_numpy() for c in ("lat", "lon", "east", "north"))))


if __name__ == "__main__":
    work, folder, listed, out = sys.argv[1:]
    days = D.may_know(open(listed).read().split())
    tor = D.tornadoes(work)
    b = {d: J.prepare.run.begins(d) for d in days}
    with Pool(4) as p:
        d = pd.concat(p.map(label, [(f"{folder}/{x}.parquet", [q for q in tor if q["t1"] > b[x] - 7200 and q["t0"] < b[x] + 93600]) for x in days], chunksize=8), ignore_index=True)
    half = d.day.map(lambda x: pd.Timestamp(x).toordinal() // 14 % 2).to_numpy()
    X, y, held = d[R.C].to_numpy(np.float32), d.y.to_numpy(), np.zeros(len(d))
    for h in (0, 1):
        held[half == h] = lgb.train(P, lgb.Dataset(X[half != h], y[half != h]), 200).predict(X[half == h])
    q = d.assign(score=held, t=d.t + R.CALC_S, id=d.storm.astype(str))
    q = [(b[k], J.table(g[g.score >= 0.03])) for k, g in q.groupby("day")]
    count = lambda h: sum(int(((np.array([z[0][i] for i in J.marks(z, h)]) >= a) & (np.array([z[0][i] for i in J.marks(z, h)]) < a + 86400)).sum()) for a, z in q)
    lo, hi = 0.03, 0.9
    for _ in range(12):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if count(m) > 2.7 * len(days) else (lo, m)
    lgb.train(P, lgb.Dataset(X, y), 200).save_model(f"{out}/first.txt")
    json.dump({"level": hi, "border": hi / 4, "rows": len(d), "right rows": int(y.sum())}, open(f"{out}/first.json", "w"))
    print(open(f"{out}/first.json").read(), {k: round(float((held >= k).mean() * 100), 2) for k in (0.004, 0.0112, hi / 4, hi)})
