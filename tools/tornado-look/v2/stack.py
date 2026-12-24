"""
Second step: the first model's chance and what else is known (the network's looks), learned on days the first model hasn't
learned from, and judged on whole days that neither has.

  python stack.py <table folder> <first model's scores> <network's tables> <out> <list of days> <way> [<way>…]

Ways: first (only the first chance, the same storms), net (with the network), net-line (the same as a regression), only (the network alone),
net-turn, turn, net-turn-line, turn-line (with the measured rotation), ptor, ptor-line (without either).
"""
import os
import sys
import time

import numpy as np

import netjoin
import train as T

PLAIN = ["c_rank_max30", "c_tvs_30", "c_range", "beam", "stp", "srh01", "maxll_mean10", "c_age", "size"]


def rows(folder, first, nets, d):
    t = T.Table(folder, d, [*PLAIN, "_ptor10", "_y", "_track", "_up"])
    p = np.clip(np.load(f"{first}/all-{d}.npy").astype(float), 1e-5, 1 - 1e-5)
    f = f"{nets}/{d}.npz"
    z = np.load(f) if os.path.exists(f) else {k: np.full(len(p), np.nan) for k in EXTRA}
    x = {"first": np.log(p / (1 - p)), "ptor10": np.nan_to_num(t.c["_ptor10"])} | {k: t.c[k] for k in PLAIN} | {k: np.asarray(z[k], float) if k in z else np.full(len(p), np.nan) for k in EXTRA}
    # How the network's word changed over the half hour.
    x["n_rise"] = x["n_here"] - x["n_mean30"]
    x["t_rise"] = x["t_vrot"] - x["t_mean30"]
    # Only as strong as the weaker of the two lowest tilts: noise is seldom in both.
    x["t_both"] = np.minimum(x["t_vrot"], x["t_vrot2"])
    return x, t.c["_y"], p


EXTRA = netjoin.NAMES + netjoin.TURN
UP = ("first", "ptor10", "n_here", "n_wide", "n_chip", "n_max30", "n_mean30")
USE = {"first": ["first"], "only": ["n_here", "n_wide", "n_chip", "n_max30", "n_mean30", "n_count", "n_km", "n_rise"]}
USE["ptor"] = ["first", "ptor10", *PLAIN]
USE["net"] = USE["ptor"] + USE["only"]
USE["net-line"] = ["first", "ptor10", "n_here", "n_wide", "n_chip", "n_max30", "n_mean30"]
# The measured rotation: beside the network, and in its place.
USE["net-turn"] = USE["net"] + [*netjoin.TURN, "t_rise", "t_both"]
USE["turn"] = USE["ptor"] + [*netjoin.TURN, "t_rise", "t_both"]
USE["net-turn-line"] = USE["net-line"] + ["t_shear", "t_vrot", "t_jump", "t_both", "t_max30", "t_mean30"]
USE["turn-line"] = ["first", "ptor10", "t_shear", "t_vrot", "t_jump", "t_both", "t_max30", "t_mean30"]
USE["ptor-line"] = ["first", "ptor10"]


def fit(way, x, y):
    names = USE[way]
    if way.endswith("-line"):
        return T.Line(x, y, c=1.0)
    import lightgbm as lgb

    p = T.PARAMS | {"num_leaves": 7, "min_child_samples": 300, "learning_rate": 0.04, "feature_fraction": 0.5, "monotone_constraints": [int(n in UP) for n in names]}
    return lgb.train(p, lgb.Dataset(x, y.astype(np.float32), feature_name=names), 250)


if __name__ == "__main__":
    folder, first, nets, out, listed, *ways = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    ds = T.days(folder, listed)
    LOW = 0.004  # below this chance a storm has no look and no say
    got = {d: rows(folder, first, nets, d) for d in ds}
    for way in ways:
        a, names = time.time(), USE[way]
        X = {d: np.stack([x[n] for n in names], 1).astype(np.float32) for d, (x, _, _) in got.items()}
        models = []
        for f in range(5):
            k = [d for d in ds if T.apart(d, f)]
            m = {d: got[d][2] >= LOW for d in k}
            models.append(fit(way, np.concatenate([X[d][m[d]] for d in k]), np.concatenate([got[d][1][m[d]] for d in k])))
        for d in ds:
            v = models[T.fold(d)].predict(X[d]) if len(X[d]) else np.zeros(0)
            np.save(f"{out}/{way}-{d}.npy", np.where(got[d][2] >= LOW, v, 0).astype(np.float32))
        print(way, len(ds), "days", round(time.time() - a), "s", flush=True)
