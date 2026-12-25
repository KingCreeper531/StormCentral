"""
The tries of PLAN.md on the tables of look.py: every day is scored by models that haven't learned from it or the 3 days around it.

  python learn.py <tables> <out folder>        → one table a day: a chance (0 to 1) per try and row, and the curves to measure by
"""
import glob
import os
import sys
import time

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
from sklearn.isotonic import IsotonicRegression

import grids_at as G  # noqa: F401  (its paths)
import train as T  # noqa: E402

PARAMS = {"objective": "binary", "learning_rate": 0.05, "num_leaves": 31, "min_child_samples": 1000, "feature_fraction": 0.4, "bagging_fraction": 0.7, "bagging_freq": 1, "lambda_l2": 20.0, "max_bin": 127, "verbose": -1, "seed": 0, "num_threads": 4}
TREES, SHARE = 400, 0.08  # of the rows that weren't struck
IDEAS = {"one": ("a_", "m_"), "two": ("b_", "m_"), "three": ("c_", "m_"), "all": ("a_", "b_", "c_", "m_")}


def main(folder, out):
    os.makedirs(out, exist_ok=True)
    days = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{folder}/2*.parquet"))
    days = [d for d in days if pq.read_metadata(f"{folder}/{d}.parquet").num_rows]
    warm = lambda d: "04" <= d[5:7] <= "09"
    free = [d for d in G.R.free() if d >= "2022-08-01"]
    w = {k: sum(warm(d) == k for d in free) / sum(warm(d) == k for d in days) for k in (True, False)}
    names = [c for c in pq.read_schema(f"{folder}/{days[0]}.parquet").names if c[0] != "_"]
    xs, ms = [], []
    for d in days:
        t = pq.read_table(f"{folder}/{d}.parquet")
        y = t.column("_y30").to_numpy()
        k = np.flatnonzero(y | (np.random.default_rng(int(d.replace("-", ""))).random(len(y)) < SHARE))
        xs.append(np.stack([t.column(c).to_numpy()[k].astype(np.float32) if c in t.column_names else np.full(len(k), np.nan, np.float32) for c in names], 1))
        ms.append(pd.DataFrame({"day": d, "y": y[k], "known": t.column("_known").to_numpy()[k], "top": t.column("_top").to_numpy()[k], "own": t.column("_own").to_numpy()[k], "w": np.where(y[k], 1, 1 / SHARE) * w[warm(d)]}))
    x, m = np.concatenate(xs), pd.concat(ms, ignore_index=True)
    del xs
    print(len(days), "days", x.shape, int(m.y.sum()), "struck rows", flush=True)
    for f in range(5):
        a, may = time.time(), m.day.isin([d for d in days if T.apart(d, f)]).to_numpy()
        q, models = m[may], {}
        curve = lambda v, k: IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(v[k], q.y[k], sample_weight=q.w[k])
        every = np.ones(len(q), bool)
        noaa, noaatop = curve(q.own, every), curve(q["top"], every)
        rule = [np.average(q.y[q.known == k], weights=q.w[q.known == k]) for k in (False, True)]
        for n, starts in IDEAS.items():
            c = [i for i, s in enumerate(names) if s.startswith(starts)]
            k = may & ~m.known.to_numpy() if n == "two" else may
            models[n] = c, lgb.train(PARAMS, lgb.Dataset(x[k][:, c], m.y[k].to_numpy(np.float32), weight=m.w[k].to_numpy(), feature_name=[names[i] for i in c]), TREES)
            if f == 0:
                g = models[n][1].feature_importance("gain")
                print(n, " ".join(f"{names[c[i]]}:{100 * g[i] / g.sum():.0f}" for i in np.argsort(-g)[:10]), flush=True)
        for d in days:
            if T.fold(d) != f:
                continue
            t = pq.read_table(f"{folder}/{d}.parquet")
            v = np.stack([t.column(c).to_numpy().astype(np.float32) if c in t.column_names else np.full(t.num_rows, np.nan, np.float32) for c in names], 1)
            known = t.column("_known").to_numpy()
            o = {c: t.column(c).to_numpy() for c in ("_k", "_place", "_known", "_before", "_y30", "_y60", "_top", "_own")}
            o |= {n: b.predict(v[:, c]) for n, (c, b) in models.items()}
            o["two"] = np.where(known, rule[1], o["two"])
            o |= {"noaa": noaa.predict(o["_own"]), "noaatop": noaatop.predict(o["_top"]), "rule": np.where(known, rule[1], rule[0])}
            pd.DataFrame(o).to_parquet(f"{out}/{d}.parquet")
        print("fold", f, round(time.time() - a), "s", flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:3])
