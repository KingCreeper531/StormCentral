"""
Boosted trees on the tables of stormrows.py. Every day is scored by a model that hasn't learned from it or the 3 days around it
(the common folds of tornado-look/v2/train.py).

  python learn.py <tables> <list of days> <out folder> <idea> [days to score]

Writes <out>/<idea>/<day>.parquet: a chance (%) for hail1, hail2 and wind within 60 and 30 minutes for each row of the day's table.
My check days are neither learned from nor scored, unless their list is given as the last argument.
"""
import datetime as dt
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import count as C
import draw_days
import reports as R
import train as T  # noqa: E402

PARAMS = {"objective": "binary", "learning_rate": 0.05, "num_leaves": 31, "min_child_samples": 400, "feature_fraction": 0.3, "bagging_fraction": 0.7, "bagging_freq": 1, "lambda_l2": 20.0, "max_bin": 127, "verbose": -1, "seed": 0, "num_threads": 4}
SHARE, TREES = 0.06, 300  # of the rows without a report
TARGETS = {"hail1": ("_hail1", 60), "hail2": ("_hail2", 60), "wind": ("_wind", 60)}
CHECK = set(open(os.path.join(R.HERE, "check-days.txt")).read().split())
IDEAS = {"all": {}, "people": {"people": True}}


def names(folder, day):
    return [c for c in pq.read_schema(f"{folder}/{day}.parquet").names if c[0] != "_"]


def read(folder, day, cols, people=False):
    t = pq.read_table(f"{folder}/{day}.parquet", columns=[*cols, *("_" + k for k in R.KINDS), "_people"])
    near = np.isfinite(np.stack([t.column("_" + k).to_numpy() for k in ("hail1", "wind")])).any(0)
    r = np.random.default_rng(dt.date.fromisoformat(day).toordinal()).random(t.num_rows)
    k = np.flatnonzero((near | (r < SHARE)) & ((not people) | (t.column("_people").to_numpy() >= C.CROWD)))
    x = np.stack([t.column(c).to_numpy()[k] for c in cols], 1).astype(np.float32)
    return x, np.stack([t.column(c).to_numpy()[k] for c, _ in TARGETS.values()], 1), np.where(near[k], 1, 1 / SHARE)


def main(folder, listed, out, idea, score=None):
    how, o = IDEAS[idea], f"{out}/{idea}"
    os.makedirs(o, exist_ok=True)
    ds = sorted(d for d in open(listed).read().split() if d not in CHECK and os.path.exists(f"{folder}/{d}.parquet"))
    cols = names(folder, ds[0])
    w = draw_days.weights(ds)
    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(lambda d: read(folder, d, cols, how.get("people", False)), ds))
    x, lead = np.concatenate([g[0] for g in got]), np.concatenate([g[1] for g in got])
    z = np.concatenate([g[2] * w[d] for d, g in zip(ds, got)])
    who = np.repeat(ds, [len(g[1]) for g in got])
    print(idea, len(ds), "days", x.shape, "rows with a report ahead", {k: int((lead[:, i] <= m).sum()) for i, (k, (_, m)) in enumerate(TARGETS.items())}, flush=True)
    todo = ds if score is None else open(score).read().split()
    for f in range(5):
        a, may, models = time.time(), np.isin(who, [d for d in ds if T.apart(d, f)]), {}
        for i, (k, (_, m)) in enumerate(TARGETS.items()):
            g = f"{o}/model-{f}-{k}.txt"  # kept: the same models score the check days
            models[k] = lgb.Booster(model_file=g) if os.path.exists(g) else lgb.train(PARAMS, lgb.Dataset(x[may], (lead[may, i] <= m).astype(np.float32), weight=z[may], feature_name=cols), TREES)
            models[k].save_model(g)
        for d in todo:
            if T.fold(d) == f:
                t = pq.read_table(f"{folder}/{d}.parquet", columns=cols)
                v = np.stack([t.column(c).to_numpy() for c in cols], 1).astype(np.float32)
                pd.DataFrame({k: 100 * b.predict(v) if len(v) else np.zeros(0) for k, b in models.items()}).astype(np.float32).to_parquet(f"{o}/{d}.parquet")
        print("fold", f, round(time.time() - a), "s", flush=True)
        if f == 0:
            for k, b in models.items():
                g = b.feature_importance("gain")
                print(k, " ".join(f"{cols[i]}:{100 * g[i] / g.sum():.0f}" for i in np.argsort(-g)[:12]))


if __name__ == "__main__":
    main(*sys.argv[1:])
