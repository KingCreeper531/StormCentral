"""
Learns the chance that a mark at a storm, begun now, would be right; and says how good it is on days it hasn't learned from.
Folds are blocks of 14 days in a row, and the 3 days on either side of a block aren't learned from: no weather system is on both sides.
"""
import datetime as dt
import glob
import os
import pickle
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow.parquet as pq

import judge
import objects as O

ROTATION = tuple(f"{a}{b}" for a in ("maxll", "p98ll", "p98ml") for b in ("", "_max30", "_mean30", "_mean10"))
# Everything else the same, more of these can only raise the chance (or, with -1, lower it).
ONE_WAY = {c: 1 for c in (*ROTATION, "p98ll_over6", "p98ll_over10", "srh01", "ebshear", "mlcape", "stp", "ehi", "c_rank", "c_tvs", "c_rank_max30", "c_tvs_30", "c_five_30")}


class Table:
    """One day's rows as features.py wrote them."""

    def __init__(self, folder, day, columns=None):
        t = pq.read_table(f"{folder}/{day}.parquet", columns=columns)
        self.day, self.b = day, O.begins(day)
        self.hits = pickle.loads(t.schema.metadata[b"hits"])
        self.there = float(t.schema.metadata[b"there"])
        self.c = {n: t.column(n).to_numpy() for n in t.column_names}
        self.track = self.c.get("_track")

    def x(self, names):
        return np.stack([self.c[n] for n in names], 1).astype(np.float32) if len(self.c[names[0]]) else np.zeros((0, len(names)), np.float32)


def days(folder, listed=None):
    have = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{folder}/*.parquet"))
    return allowed(have) if listed is None else [d for d in allowed(open(listed).read().split()) if d in set(have)]


CLOSED = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tornado-ai", "closed-days.txt")


def allowed(ds):
    """Without the days that stay closed until a model is frozen (OPEN=1 is for the final count only)."""
    if os.environ.get("OPEN") == "1":
        return list(ds)
    with open(CLOSED) as f:
        closed = set(f.read().split())
    return [d for d in ds if d not in closed]


def beside_exam(day, days=3):
    """Within three days of a closed day of 2023 or later: the model for the exam does not learn from it (GAIN.md); the final one may."""
    with open(CLOSED) as f:
        closed = {d for d in f.read().split() if d >= "2023"}
    d = dt.date.fromisoformat(day)
    return any(str(d + dt.timedelta(days=k)) in closed for k in range(-days, days + 1))


def fold(day, n=5, block=14):
    return dt.date.fromisoformat(day).toordinal() // block % n


def apart(day, f, days=3):
    """May a model that will judge fold f learn from this day?"""
    d = dt.date.fromisoformat(day)
    return all(fold(str(d + dt.timedelta(days=k))) != f for k in range(-days, days + 1))


def learning(folder, ds, names, share=0.5, seed=0):
    """Rows to learn from: a random share of every day's."""
    def one(d):
        t = Table(folder, d, [*names, "_y", "_t"])
        r = np.random.default_rng([seed, dt.date.fromisoformat(d).toordinal()])
        k = np.flatnonzero((r.random(len(t.c["_t"])) < share) & (t.c["_t"] >= t.b) & (t.c["_t"] < t.b + 86400))
        return t.x(names)[k], t.c["_y"][k]

    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(one, ds))
    return np.concatenate([g[0] for g in got]), np.concatenate([g[1] for g in got]), np.repeat(ds, [len(g[1]) for g in got])


PARAMS = {"objective": "binary", "learning_rate": 0.05, "num_leaves": 15, "min_child_samples": 600, "feature_fraction": 0.4, "bagging_fraction": 0.6, "bagging_freq": 1, "lambda_l2": 20.0, "verbose": -1, "num_threads": int(os.environ.get("THREADS", 4)), "max_bin": 127}


def trees(x, y, names, rounds=300, **more):
    import lightgbm as lgb

    p = PARAMS | {"monotone_constraints": [ONE_WAY.get(n, 0) for n in names]} | more
    return lgb.train(p, lgb.Dataset(x, y.astype(np.float32), feature_name=list(names), free_raw_data=True), rounds)


class Line:
    """Logistic regression on squeezed and scaled values, missing ones at the middle."""

    def __init__(self, x, y, c=0.05, most=700_000):
        if len(y) > most:
            k = np.random.default_rng(0).random(len(y)) < most / len(y)
            x, y = x[k], y[k]
        from sklearn.linear_model import LogisticRegression

        x = self.squeeze(x)
        self.mid = np.nan_to_num(np.nanmedian(x, 0))
        x = np.where(np.isnan(x), self.mid, x)
        self.m, self.s = x.mean(0), np.maximum(x.std(0), 1e-6)
        self.lr = LogisticRegression(C=c, max_iter=150).fit(np.clip((x - self.m) / self.s, -5, 5), y)

    @staticmethod
    def squeeze(x):
        return np.sign(x) * np.log1p(np.abs(x))

    def predict(self, x):
        x = self.squeeze(x)
        x = np.where(np.isnan(x), self.mid, x)
        return self.lr.predict_proba(np.clip((x - self.m) / self.s, -5, 5))[:, 1]


def judged(folder, ds, tor, value, grid=judge.GRID, delay=O.CALC_S):
    """value(table) → one number per row. Marks on the given days."""
    def one(d):
        t = value.table(d) if hasattr(value, "table") else Table(folder, d)
        near = [q for q in tor if q["day"] == d]
        return d, judge.counted(t, near, value(t), t.c["_up"] + delay, grid)

    return judge.Result(ds, dict(map(one, ds)), tor, grid)
