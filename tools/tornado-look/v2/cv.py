"""
Compares ways to learn, each judged on whole days it hasn't learned from (five folds of the learning days).

  python cv.py <table folder> <list of days> <out> <way> [way…]
"""
import os
import sys
import time

import numpy as np

import judge
import objects as O
import train as T

TIME = ("_max30", "_mean30", "_mean10", "_change10", "_change20", "_change30", "p98ll_over6", "p98ll_over10", "unsteady", "turned", "slowed", "age", "speed")
SPACE = ("near40", "near100", "p98ll_near", "p98ll_rank", "maxll_near", "flash_near", "size_near", "offmean_right", "offmean_speed", "nearest", "thin", "filled", "across", "long", "wide")
is_time = lambda c: any(c.endswith(e) or c == e for e in TIME)


def names_of(way, everything):
    # growth: NOAA's newer files no longer have it.
    base = [c for c in everything if c[0] != "_" and c != "growth"]
    if way.startswith("now"):
        return [c for c in base if not is_time(c) and c not in SPACE]
    if way.startswith("time"):
        return [c for c in base if c not in SPACE]
    if way.startswith("space"):
        return [c for c in base if not is_time(c)]
    if way.startswith("noclock"):
        return [c for c in base if c not in ("hour", "lat")]
    if way.startswith("cells"):  # only what the storm list gives
        return [c for c in base if c.startswith("c_") and c not in ("c_gap", "c_middle", "c_ahead", "c_right")]
    if way.startswith("ptor"):
        return [*base, "_ptor"]
    return base


def learn(way, x, y, names):
    if way.endswith("line"):
        return T.Line(x, y)
    more = {}
    if "+small" in way:
        more = {"num_leaves": 7}
    if "+big" in way:
        more = {"num_leaves": 31, "min_child_samples": 800}
    if "+free" in way:
        more = {"monotone_constraints": None}
    return T.trees(x, y, names, 600 if "+long" in way else 300, **more)


if __name__ == "__main__":
    folder, listed, out, *ways = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    ds = T.days(folder, listed)
    names = [c for c in T.Table(folder, ds[0]).c if c[0] != "_"] + ["_ptor"]
    x, y, who = T.learning(folder, ds, names)
    may = {d: [T.apart(d, f) for f in range(5)] for d in ds}
    may = np.array([may[d] for d in who])
    print(len(ds), "days", x.shape, int(y.sum()), flush=True)
    for way in ways:
        a, use = time.time(), names_of(way, names)
        i = [names.index(c) for c in use]
        models = [learn(way, x[may[:, f]][:, i], y[may[:, f]], use) for f in range(5)]
        for d in ds:
            t = T.Table(folder, d, use)
            np.save(f"{out}/{way}-{d}.npy", models[T.fold(d)].predict(t.x(use)).astype(np.float32))
        print(way, round(time.time() - a), "s", flush=True)
