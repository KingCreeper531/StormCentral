#!/usr/bin/env python3
"""One curve that turns the chances of learn.py into chances that come true, fitted on whole days the trees hadn't learned from.

  python calibrate.py <scores.parquet> <out.parquet>

chance = 1 / (1 + exp(-(a + b * log(p / (1 - p))))), fitted for each fold on the other folds' days, 3 days apart, so no day
is measured with a curve that saw it. Ranges are drawn over 5-day blocks. The curve only rises, so within a fold no order changes.
"""
import shutil, sys

import numpy as np
import pandas as pd

import learn
import train as T


def fit(p, y, w):
    x, c = np.stack([np.ones(len(p)), np.log(p / (1 - p))], 1), np.array([0.0, 1.0])
    for _ in range(50):
        q = 1 / (1 + np.exp(-x @ c))
        step = np.linalg.solve((x * (w * q * (1 - q))[:, None]).T @ x, x.T @ (w * (y - q)))
        c = c + step
        if abs(step).max() < 1e-9:
            break
    return c


def table(p, r, name):
    block = pd.to_datetime(r.day).map(lambda d: d.toordinal() // 5).to_numpy()
    for lo, hi in ((0.02, 0.05), (0.05, 0.1), (0.1, 0.2), (0.2, 0.3), (0.3, 0.5), (0.5, 1.01)):
        k = (p >= lo) & (p < hi)
        if k.sum() < 50:
            print(f"{name} {lo:.2f} to {min(hi, 1):.2f}: {k.sum()} rows, too few")
            continue
        g = pd.DataFrame({"b": block[k], "w": r.weight.to_numpy()[k], "y": (r.weight * r.y).to_numpy()[k], "p": (r.weight * p).to_numpy()[k]}).groupby("b").sum()
        draw = np.random.default_rng(0).integers(0, len(g), (2000, len(g)))
        s = g.y.to_numpy()[draw].sum(1) / g.w.to_numpy()[draw].sum(1)
        print(f"{name} {lo:.2f} to {min(hi, 1):.2f}: said {g.p.sum() / g.w.sum():.3f}, came {g.y.sum() / g.w.sum():.3f} [{np.quantile(s, .05):.3f} to {np.quantile(s, .95):.3f}], {k.sum()} rows")


if __name__ == "__main__":
    r = pd.read_parquet(sys.argv[1])
    day, p = r.day.astype(str), r.score.clip(1e-5, 1 - 1e-5)
    r["day"] = day
    fold, out = day.map({d: T.fold(d) for d in day.unique()}), np.zeros(len(r))
    for f in range(5):
        away = day.map({d: T.apart(d, f) for d in day.unique()})
        a, b = fit(p[away].to_numpy(), r.y[away].to_numpy(float), r.weight[away].to_numpy())
        out[fold == f] = 1 / (1 + np.exp(-(a + b * np.log(p[fold == f] / (1 - p[fold == f])))))
        print(f"fold {f}: a {a:.2f}, b {b:.2f}")
    table(p, r, "before")
    r["score"] = out
    table(r.score, r, "after ")
    r.to_parquet(sys.argv[2])
    shutil.copy(*(f.replace(".parquet", ".days.json") for f in sys.argv[1:3]))
