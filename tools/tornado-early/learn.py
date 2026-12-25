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
import json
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
MODELS = os.environ.get("MODELS")  # a folder: the models are kept there, for score.py
AIR = lambda c: c.startswith("e_")
NEAR = lambda c: c.startswith("p_")
CLOCK = ("lat", "hour", "season")


def weights(days, work):
    """Day → how many free days it stands for. Compare days stand for themselves."""
    n = collections.Counter(q["day"] for q in places.O.tornadoes(work))
    same = set(days_of("compare-days.txt"))
    kind = lambda d: "same" if d in same else "rich" if n[d] >= 4 else "quiet"
    every, have = (collections.Counter(map(kind, x)) for x in (days_of("free-days.txt"), days))
    return {d: every[kind(d)] / have[kind(d)] for d in days}


BESIDE = ("env", "near")  # the folders of surroundings.py and nearest.py, next to the tables' folder


SITES = np.array(list(json.load(open(os.path.join(HERE, "../tornado-look/radars.json"))).values()), float)[:, :2]
VIEW = ("r_km", "r_km2", "r_in", "r_side")


def view(lat, lon, east, north):
    """How the radars see each place: km to the nearest and to the second nearest one, and its motion toward the nearest and across, m/s."""
    dy = 111.2 * (SITES[:, 0] - lat[:, None])
    dx = 111.2 * (SITES[:, 1] - lon[:, None]) * np.cos(np.radians((SITES[:, 0] + lat[:, None]) / 2))
    r = np.hypot(dx, dy)
    k, i = np.argsort(r, 1)[:, :2], np.arange(len(r))
    a, b = r[i, k[:, 0]], r[i, k[:, 1]]
    x, y = dx[i, k[:, 0]] / np.maximum(a, 1), dy[i, k[:, 0]] / np.maximum(a, 1)
    return dict(zip(VIEW, (v.astype(np.float32) for v in (a, b, east * x + north * y, east * y - north * x))))


def beside(folder, day):
    return [f for f in (f"{os.path.dirname(os.path.abspath(folder))}/{k}/{day}.parquet" for k in BESIDE) if os.path.exists(f)]


def columns(folder, day):
    return pq.read_schema(f"{folder}/{day}.parquet").names, [c for f in beside(folder, day) for c in pq.read_schema(f).names]


def load(folder, day, names=None):
    """A day's table of places.py, with the ones of surroundings.py and nearest.py row for row beside it."""
    have, more = columns(folder, day)
    names = [*have, *(c for c in more if c[0] != "_")] if names is None else names
    t = pq.read_table(f"{folder}/{day}.parquet", columns=[c for c in names if c in have])
    if any(c in VIEW for c in names):
        spot = pq.read_table(f"{folder}/{day}.parquet", columns=["_lat", "_lon", "_east", "_north"])
        for c, v in view(*(spot.column(k).to_numpy().astype(float) for k in ("_lat", "_lon", "_east", "_north"))).items():
            if c in names:
                t = t.append_column(c, pa.array(v))
    want = [c for c in names if c not in have and c not in VIEW]
    if want:
        row, found = pq.read_table(f"{folder}/{day}.parquet", columns=["_row"]).column(0).to_numpy(), {}
        for f in beside(folder, day):
            some = [c for c in want if c in pq.read_schema(f).names]
            if some:
                e = pq.read_table(f, columns=[*some, "_row"])
                if e.num_rows != len(row) or (e.column("_row").to_numpy() != row).any():
                    raise ValueError(f"{f}: made from another table")
                found |= {c: e.column(c) for c in some}
        for c in want:
            t = t.append_column(c, found[c] if c in found else pa.nulls(len(row), pa.float32()))
    return t.select(names)


def read(folder, day, names, share, ahead=None, even=0.0):
    """even: how far the right rows of one tornado (told apart by the minute it begins) share one weight: 0 not at all, 1 fully.
    ahead: a right row only teaches when its tornado begins at least so many minutes later; the other right rows are left out."""
    t = load(folder, day, [*names, "_y", "_lead", "_seen"])
    y = t.column("_y").to_numpy()
    use = ~y | (np.nan_to_num(t.column("_lead").to_numpy(), nan=-99) >= ahead) if ahead is not None else np.ones(len(y), bool)
    r = np.random.default_rng(dt.date.fromisoformat(day).toordinal())
    k = np.flatnonzero(use & (y | (r.random(len(y)) < share)))
    return np.stack([t.column(c).to_numpy()[k] for c in names], 1).astype(np.float32), y[k], np.where(y[k], one(t, y, even)[k], 1 / share)


def one(t, y, even):
    w = np.ones(len(y))
    if even and y.any():
        begins = np.round(t.column("_seen").to_numpy()[y] / 60 + t.column("_lead").to_numpy()[y])
        _, which, rows = np.unique(begins, return_inverse=True, return_counts=True)
        w[y] = 1 / rows[which] ** even
    return w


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


def main(folder, out, work, choose, part=1.0, ahead=None, near=lambda c: False, even=0.0, rounds=400, threads=4, **more):
    ds = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{folder}/*.parquet"))
    if ONLY:
        ds = [d for d in ds if d in ONLY]
    names = [c for part in columns(folder, max(ds)) for c in part if c[0] != "_"]
    names = [c for c in choose([c for c in names if not NEAR(c)]) if not NEAR(c)] + [c for c in names if NEAR(c) and near(c)]
    more = {k: v(names) if callable(v) else v for k, v in more.items()}
    w = weights(ds, work)
    some = set(np.random.default_rng(int(os.environ.get("HALF", 3))).permutation(ds)[: round(part * len(ds))])
    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(lambda d: read(folder, d, names, SHARE, ahead, even), ds))
    x, y = np.concatenate([g[0] for g in got]), np.concatenate([g[1] for g in got])
    z = np.concatenate([g[2] * w[d] for d, g in zip(ds, got)])
    if even:
        z[y] *= sum(w[d] * g[1].sum() for d, g in zip(ds, got)) / z[y].sum()  # all right rows together weigh as much as before
    who = np.repeat(ds, [len(g[1]) for g in got])
    print(len(ds), "days", x.shape, int(y.sum()), "right rows", flush=True)
    parts, gain = [], 0
    for f in range(5):
        may = np.isin(who, [d for d in ds if d in some and T.apart(d, f)])
        a = time.time()
        m = lgb.train(PARAMS | {"num_threads": threads} | more, lgb.Dataset(x[may], y[may].astype(np.float32), weight=z[may], feature_name=names), rounds)
        gain = gain + m.feature_importance("gain")
        if MODELS:
            m.save_model(f"{MODELS}/trees-{PARAMS['seed']}-{f}.txt")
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
# "&near": ProbSevere's numbers for the nearest storm as well; "&ptor": only its chance of a tornado and how near it is.
NEARS = {"near": lambda c: True, "ptor": lambda c: c.startswith("p_ptor") or c in ("p_km", "p_mid")}
# "/small", "/short": simpler trees, which can learn less of a single day by heart. "/each", "/half": every tornado has the same say, fully or half-way.
TREES = {"small": {"num_leaves": 7, "min_child_samples": 2000}, "short": {"rounds": 120}, "each": {"even": 1.0}, "half": {"even": 0.5}}
IDEAS = {
    "none": lambda n: [],
    "all": lambda n: [c for c in n if c not in CLOCK and not AIR(c)],
    "air": lambda n: [c for c in n if c not in CLOCK],
    "few": lambda n: [c for c in n if c not in CLOCK and (not AIR(c) or c in FEW)],
    "few-view": lambda n: [*(c for c in n if c not in CLOCK and (not AIR(c) or c in FEW)), *VIEW],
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
        idea, _, trees = idea.partition("/")
        idea, _, near = idea.partition("&")
        idea, _, ahead = idea.partition("+")  # "all+10": learn from what comes 10 minutes or more before a beginning
        more = {"monotone_constraints": lambda n: [UP.get(c, 0) for c in n]} if idea.endswith("-up") else {}
        main(folder, out, work, IDEAS[idea], float(sys.argv[4]) if len(sys.argv) > 4 else 1.0, float(ahead) if ahead else None, NEARS.get(near, lambda c: False), **more, **TREES.get(trees, {}))
