"""
Boosted trees on the tables of places.py, every day scored by a model that hasn't learned from it or the 3 days around it.

  python learn.py <tables> <out.parquet> <idea> [share]     idea: a name in IDEAS, or in RULES (nothing learned)
                                                            share: learn from this part of the days only, for the learning curve (HALF=<number>: another draw of days)

Folds are whole blocks of 14 days. Rows without a tornado are thinned out, with their weight kept. Days with four or more
tornadoes were read first, so days get the weight that makes up for it (free-days.txt is what they are drawn from).
"""
import collections
import datetime as dt
import glob
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

import places
import train as T

HERE = os.path.dirname(os.path.abspath(__file__))
days_of = lambda f: open(os.path.join(HERE, "../tornado-proof", f)).read().split()
PARAMS = {"objective": "binary", "learning_rate": 0.05, "num_leaves": 31, "min_child_samples": 400, "feature_fraction": 0.3, "bagging_fraction": 0.7, "bagging_freq": 1, "lambda_l2": 20.0, "max_bin": 127, "verbose": -1, "seed": int(os.environ.get("SEED", 0))}
SHARE = 0.08  # of the rows without a tornado
ONLY = set(open(os.environ["DAYS"]).read().split()) if "DAYS" in os.environ else None  # compare ideas on the same days while more are read
AIR = lambda c: c.startswith("e_")
CLOCK = ("lat", "hour", "season")


def weights(days, work):
    """Day → how many free days it stands for. Compare days stand for themselves."""
    n = collections.Counter(q["day"] for q in places.O.tornadoes(work))
    same = set(days_of("compare-days.txt"))
    kind = lambda d: "same" if d in same else "rich" if n[d] >= 4 else "quiet"
    every, have = (collections.Counter(map(kind, x)) for x in (days_of("free-days.txt"), days))
    return {d: every[kind(d)] / have[kind(d)] for d in days}


def columns(folder, day):
    e = f"{os.path.dirname(os.path.abspath(folder))}/env/{day}.parquet"
    return pq.read_schema(f"{folder}/{day}.parquet").names, pq.read_schema(e).names if os.path.exists(e) else []


def load(folder, day, names=None):
    """A day's table of places.py, with the surroundings of surroundings.py row for row beside it."""
    have, air = columns(folder, day)
    names = [*have, *(c for c in air if c[0] != "_")] if names is None else names
    t = pq.read_table(f"{folder}/{day}.parquet", columns=[c for c in names if c in have])
    if not set(names) <= set(have):
        e = pq.read_table(f"{os.path.dirname(os.path.abspath(folder))}/env/{day}.parquet")
        if t.num_rows != e.num_rows or (pq.read_table(f"{folder}/{day}.parquet", columns=["_row"]).column(0).to_numpy() != e.column("_row").to_numpy()).any():
            raise ValueError(f"{day}: surroundings of another table")
        for c in names:
            if c not in have:
                t = t.append_column(c, e.column(c) if c in e.column_names else pa.nulls(e.num_rows, pa.float32()))
    return t


def read(folder, day, names, share, ahead=None):
    """ahead: a right row only teaches when its tornado begins at least so many minutes later; the other right rows are left out."""
    t = load(folder, day, [*names, "_y", "_lead"])
    y = t.column("_y").to_numpy()
    use = ~y | (np.nan_to_num(t.column("_lead").to_numpy(), nan=-99) >= ahead) if ahead is not None else np.ones(len(y), bool)
    r = np.random.default_rng(dt.date.fromisoformat(day).toordinal())
    k = np.flatnonzero(use & (y | (r.random(len(y)) < share)))
    return np.stack([t.column(c).to_numpy()[k] for c in names], 1).astype(np.float32), y[k], np.where(y[k], 1, 1 / share)


def said(t, day, score, weight):
    """A day's rows with their score, in the judge's columns."""
    q = pd.DataFrame({c[1:]: t.column(c).to_numpy() for c in ("_seen", "_lat", "_lon", "_east", "_north", "_track", "_y", "_lead", "_row")}).rename(columns={"seen": "t"})
    return q.assign(score=score, day=day, id=q.track.astype(str), weight=weight)


def rule(folder, out, work, how):
    ds = [d for d in sorted(os.path.basename(f)[:10] for f in glob.glob(f"{folder}/*.parquet")) if not ONLY or d in ONLY]
    w, parts = weights(ds, work), []
    for d in ds:
        t = pq.read_table(f"{folder}/{d}.parquet")
        q = said(t, d, how(lambda c: np.nan_to_num(t.column(c).to_numpy().astype(float))), w[d])
        parts.append(q[q.score >= 2])
    pd.concat(parts, ignore_index=True).to_parquet(out)
    pd.Series(w, name="weight").to_json(out.replace(".parquet", ".days.json"))


def main(folder, out, work, choose, part=1.0, ahead=None, rounds=400, threads=4, **more):
    ds = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{folder}/*.parquet"))
    if ONLY:
        ds = [d for d in ds if d in ONLY]
    names = [c for part in columns(folder, max(ds)) for c in part if c[0] != "_"]
    names = choose(names)
    more = {k: v(names) if callable(v) else v for k, v in more.items()}
    w = weights(ds, work)
    some = set(np.random.default_rng(int(os.environ.get("HALF", 3))).permutation(ds)[: round(part * len(ds))])
    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(lambda d: read(folder, d, names, SHARE, ahead), ds))
    x, y = np.concatenate([g[0] for g in got]), np.concatenate([g[1] for g in got])
    z = np.concatenate([g[2] * w[d] for d, g in zip(ds, got)])
    who = np.repeat(ds, [len(g[1]) for g in got])
    print(len(ds), "days", x.shape, int(y.sum()), "right rows", flush=True)
    parts, gain = [], 0
    for f in range(5):
        may = np.isin(who, [d for d in ds if d in some and T.apart(d, f)])
        a = time.time()
        m = lgb.train(PARAMS | {"num_threads": threads} | more, lgb.Dataset(x[may], y[may].astype(np.float32), weight=z[may], feature_name=names), rounds)
        gain = gain + m.feature_importance("gain")
        for d in ds:
            if T.fold(d) == f:
                t = load(folder, d, [*names, "_seen", "_lat", "_lon", "_east", "_north", "_track", "_y", "_lead", "_row"])
                q = said(t, d, m.predict(np.stack([t.column(c).to_numpy() for c in names], 1).astype(np.float32), num_threads=threads) if t.num_rows else [], w[d])
                parts.append(q[q.score > 0.002])
        print("fold", f, round(time.time() - a), "s", flush=True)
    pd.concat(parts, ignore_index=True).to_parquet(out)
    pd.Series(w, name="weight").to_json(out.replace(".parquet", ".days.json"))  # also the days on which nothing is said
    print(" ".join(f"{names[i]}:{100 * gain[i] / gain.sum():.1f}" for i in np.argsort(-gain)[:40]))


FEW = ("e_stp_avg", "e_srh1_avg", "e_cape3_avg", "e_mlcape_avg", "e_sh6_avg", "e_sh1_avg", "e_lcl", "e_mlcin")
# "-up": with everything else the same, more of these can only raise the chance (or, with -1, lower it).
UP = {**{c: 1 for c in FEW}, "e_lcl": -1, **{c: 1 for c in ("ll_top", "ll_n4", "ll_n8", "ll_sum", "lls_max3", "lls_avg3", "lls_max3_best", "ll_top_best", "ll_sum_best", "ml_top", "ml_n4", "ml_n8", "ml_sum", "mls_max3", "mls_avg3", "ml_top_best")}}
NOW = lambda c: not any(c.endswith(f"_{k}") for k in (4, 8, 12, 16, 24, 32, 40)) and "_d" not in c and not c.endswith("_best") and c not in ("age", "steps")
IDEAS = {
    "all": lambda n: [c for c in n if c not in CLOCK and not AIR(c)],
    "air": lambda n: [c for c in n if c not in CLOCK],
    "few": lambda n: [c for c in n if c not in CLOCK and (not AIR(c) or c in FEW)],
    "few-up": lambda n: [c for c in n if c not in CLOCK and (not AIR(c) or c in FEW)],
    "all-up": lambda n: [c for c in n if c not in CLOCK and not AIR(c)],
    "air-clock": lambda n: n,
    "air-now": lambda n: [c for c in n if c not in CLOCK and (NOW(c) or AIR(c))],
    "only-air": lambda n: [c for c in n if AIR(c)],
    "now": lambda n: [c for c in n if NOW(c) and c not in CLOCK and not AIR(c)],
    "shear": lambda n: [c for c in n if c.startswith(("ll", "ml", "sm", "msm")) and c not in CLOCK],
}
# The smoothed shear within 3 km, 0.001/s; a little of the other one decides between equals.
RULES = {
    "rule-low": lambda c: c("lls_max3") + 0.001 * c("mls_max3"),
    "rule-mid": lambda c: c("mls_max3") + 0.001 * c("lls_max3"),
    "rule-both": lambda c: np.minimum(c("lls_max3"), c("mls_max3")) + 0.001 * c("lls_max3"),
}
if __name__ == "__main__":
    folder, out, idea = sys.argv[1:4]
    work = os.path.dirname(os.path.abspath(folder))
    if idea in RULES:
        rule(folder, out, work, RULES[idea])
    else:
        idea, _, ahead = idea.partition("+")  # "all+10": learn from what comes 10 minutes or more before a beginning
        more = {"monotone_constraints": lambda n: [UP.get(c, 0) for c in n]} if idea.endswith("-up") else {}
        main(folder, out, work, IDEAS[idea], float(sys.argv[4]) if len(sys.argv) > 4 else 1.0, float(ahead) if ahead else None, **more)
