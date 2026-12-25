"""
One list of marks out of both paths.

  python join.py <work> <days> <out folder> <path 1's table> <path 2's table> [name=table…]

Every row of either path is a candidate. Beside its own chance stands the other path's last word within 10 km (rows.beside). A second
small step turns both into one chance. It learns on days that neither path had learned from, and every day is scored by a step that
hasn't learned from it or the 3 days around it (blocks of 14 days, the paths' own folds). Ways, simplest first:

  one, two    a path alone, for comparison
  either      the higher of both chances, each first set right by itself (a curve on its own chance)
  line        a straight line on both chances, and whether each path says anything
  line+<x>    the same with a new input's columns
  trees       small trees on the same columns
"""
import os
import sys

import numpy as np
import pandas as pd

import rows
import count as C
import places

LOWEST = 1e-4
logit = lambda p: np.log(np.clip(p, LOWEST, 1 - LOWEST) / (1 - np.clip(p, LOWEST, 1 - LOWEST)))
# New inputs: name → (columns, km, seconds a value holds, pick: the column whose highest counts, None for the nearest place)
INPUTS = {}


def table(one, two, truth, days, more={}):
    """All rows of both paths with the other one's word beside them, the new inputs' columns, and whether a mark begun here would be right."""
    by = {k: dict(tuple(q.groupby("day"))) for k, q in {"one": one, "two": two, **more}.items()}
    out = []
    for d in days:
        a, b = by["one"].get(d, one[:0]), by["two"].get(d, two[:0])
        parts = []
        for me, x, y in (("one", a, b), ("two", b, a)):
            s = rows.beside(x, y, ["score"])
            q = x[rows.NEED].reset_index(drop=True)
            q["one"], q["two"] = (q.score, s[:, 0]) if me == "one" else (s[:, 0], q.score)
            q["far"], q["from"] = s[:, 1], me
            q["id"] = me + " " + q.id.astype(str)
            parts.append(q)
        q = pd.concat(parts, ignore_index=True)
        for name in more:
            c, km, old, pick = INPUTS[name]
            v = rows.beside(q, by[name].get(d, more[name][:0]), c, pick, km, old)
            for k, n in enumerate(c):
                q[f"{name}_{n}"] = v[:, k]
        near = truth.near(d)[0]
        q["y"] = places.right(near, *(q[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north")))[0] if len(q) else []
        out.append(q)
    return pd.concat(out, ignore_index=True)


def columns(q, names):
    """What a line sees: each chance as log odds (0 where a path is silent) and whether it says anything."""
    x = []
    for n in names:
        v = q[n].to_numpy(float)
        here = np.isfinite(v)
        x += [np.where(here, logit(v) if n in ("one", "two") else v, 0), here]
    return np.stack(x, 1).astype(float)


class Line:
    def __init__(self, x, y, w):
        from sklearn.linear_model import LogisticRegression

        self.m, self.s = np.average(x, 0, w), np.maximum(np.sqrt(np.average((x - np.average(x, 0, w)) ** 2, 0, w)), 1e-6)
        self.lr = LogisticRegression(max_iter=500).fit((x - self.m) / self.s, y, sample_weight=w / w.mean())

    def predict(self, x):
        return self.lr.predict_proba((x - self.m) / self.s)[:, 1]

    def said(self, names):
        return dict(zip([n + e for n in names for e in ("", " there")], (self.lr.coef_[0] / self.s).round(3)))


class Trees:
    def __init__(self, x, y, w, seed=0):
        import lightgbm as lgb

        p = {"objective": "binary", "learning_rate": 0.04, "num_leaves": 7, "min_child_samples": 400, "lambda_l2": 20.0, "bagging_fraction": 0.7, "bagging_freq": 1, "feature_fraction": 0.7, "verbose": -1, "num_threads": 4, "seed": seed}
        self.m = lgb.train(p, lgb.Dataset(x, y.astype(np.float32), weight=w), 200)

    def predict(self, x):
        return self.m.predict(x)


def folds(q, w, names, make):
    """Each row's chance by a step that hasn't learned from its day or the 3 around it."""
    days, u = q.day.to_numpy(), q.day.map(w).to_numpy(float)
    x, y, out = columns(q, names), q.y.to_numpy(bool), np.zeros(len(q))
    where, models = {d: (rows.fold(d), [rows.apart(d, f) for f in range(5)]) for d in set(days)}, []
    fold, apart = np.array([where[d][0] for d in days]), np.array([where[d][1] for d in days])
    for f in range(5):
        k, me = apart[:, f], fold == f
        if not me.any():
            continue
        m = make(x[k], y[k], u[k])
        models.append(m)
        out[me] = m.predict(x[me])
    return out, models


def ways(q, w, extra=()):
    """Name → list of rows with a score."""
    keep = ["day", "t", "lat", "lon", "east", "north", "id"]
    res = {k: q.loc[q["from"] == k, [*keep, "score"]] for k in ("one", "two")}
    alone = [folds(q.assign(**{o: np.nan}), w, [k], Line)[0] for k, o in (("one", "two"), ("two", "one"))]
    alone = [np.where(np.isfinite(q[k].to_numpy(float)), v, 0) for k, v in zip(("one", "two"), alone)]
    res["either"] = q[keep].assign(score=np.maximum(*alone))
    p, m = folds(q, w, ["one", "two"], Line)
    res["line"] = q[keep].assign(score=p)
    print("line, one of five:", m[0].said(["one", "two"]))
    for draw in (0, 1):
        res[f"trees {draw + 1}"] = q[keep].assign(score=folds(q, w, ["one", "two"], lambda *a: Trees(*a, draw))[0])
    for name in extra:
        c = [f"{name}_{n}" for n in INPUTS[name][0]]
        res[f"line+{name}"] = q[keep].assign(score=folds(q, w, ["one", "two", *c], Line)[0])
    return res


def main(work, listed, out, one, two, *more):
    want = open(listed).read().split()
    more = dict(m.split("=", 1) for m in more)
    one, two = rows.load(one, want), rows.load(two, want)
    assert set(one.day) | set(two.day) <= set(want), "a day that wasn't asked for"
    truth, days = C.Truth(work), rows.allowed(want)
    q = table(one, two, truth, days, {k: rows.load(v, want) for k, v in more.items()})
    w = rows.day_weights(days, work)
    os.makedirs(out, exist_ok=True)
    res = {}
    for k, v in ways(q, w, more).items():
        v.to_parquet(f"{out}/{k}.parquet")
        res[k] = C.Counted(truth, days, v)
    big = sorted(days, key=lambda d: -sum(x["day"] == d for x in truth.near(d)[0]))[:3]
    better = max(("one", "two"), key=lambda k: C.compare({k: res[k]}, w, (2.7,)).right[0])
    for leave in ((), big):
        print(f"\n{len(days) - len(leave)} days" + (f", without {', '.join(leave)}" if leave else "") + f"; against the better path alone ({better})")
        print(C.shown(C.compare({k: v for k, v in res.items() if not k.startswith("trees")}, w, base=better, without=leave)))
        print("\nagainst the line")
        print(C.shown(C.compare({k: v for k, v in res.items() if k.startswith(("line", "trees"))}, w, base="line", without=leave)), flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
