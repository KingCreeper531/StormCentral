"""
The second gate: at the same chance of path 1's second step, does an extra look tell the storms apart?

  python gate.py <work> <days.txt> <joined.parquet>
"""
import sys

import numpy as np
import pandas as pd

import base as B
import train as T

VALUES = ("shear", "vrot", "jump", "antivrot", "max30", "mean30")


def columns(p):
    return [f"{p}_{n}" for n in VALUES]


def logit(p):
    p = np.clip(np.asarray(p, float), 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def folds(day):
    """Path 1's: judged by a model that hasn't learned from the fold or the 3 days beside it."""
    u, k = np.unique(day, return_inverse=True)
    f = np.array([T.fold(x) for x in u])
    ok = np.array([[T.apart(x, j) for j in range(5)] for x in u])
    return f[k], ok[k]


def learn(x, y, day, weight=None, c=1.0):
    """Held-out chance of each row."""
    f, ok = folds(day)
    out = np.full(len(y), np.nan)
    for j in range(5):
        m = f == j
        if m.any():
            out[m] = T.Line(x[ok[:, j]], y[ok[:, j]], c=c).predict(x[m])
    return np.clip(out, 1e-5, 1 - 1e-5)


def gain(p, q, y, day, days):
    """Log likelihood q has over p, per 100 right rows, with its range over blocks of 5 days, and without the biggest day."""
    one = np.where(y, np.log(q / p), np.log((1 - q) / (1 - p)))
    at = pd.Categorical(day, categories=days).codes
    a, n = np.bincount(at, one, minlength=len(days)), np.bincount(at, y, minlength=len(days)).astype(float)
    W = B.J.draws(days)
    big = n.argmax()

    def text(a, n):
        lo, hi = np.nanpercentile(100 * (a @ W) / np.maximum(n @ W, 1), [5, 95])
        return f"{100 * a.sum() / max(n.sum(), 1):+.1f} ({lo:+.1f} to {hi:+.1f})"

    a2, n2 = a.copy(), n.copy()
    a2[big] = n2[big] = 0
    return text(a, n) + "; without the biggest day " + text(a2, n2)


def same_chance(v, p, y, day, days, steps=20):
    """Of two rows of the same chance, one right and one wrong: how often the right one has the higher value (range over blocks of days)."""
    ok = np.isfinite(v)
    v, p, y, day = v[ok], p[ok], y[ok], np.asarray(day)[ok]
    cut = np.unique(np.quantile(p[y], np.linspace(0, 1, steps + 1)[1:-1]))
    s = np.searchsorted(cut, p)
    at = pd.Categorical(day, categories=days).codes
    # The share of wrong rows of the step that each right row is above.
    num, den = np.zeros(len(days)), np.zeros(len(days))
    for k in range(len(cut) + 1):
        a, b = (s == k) & y, (s == k) & ~y
        if a.sum() and b.sum():
            w = np.sort(v[b])
            u = (np.searchsorted(w, v[a]) + np.searchsorted(w, v[a], side="right")) / 2 / len(w)
            np.add.at(num, at[a], u)
            np.add.at(den, at[a], 1)
    W = B.J.draws(days)
    lo, hi = np.nanpercentile((num @ W) / np.maximum(den @ W, 1), [5, 95])
    return f"{num.sum() / den.sum():.3f} ({lo:.3f} to {hi:.3f}), {int(den.sum())} right rows"


if __name__ == "__main__":
    work, listed, joined = sys.argv[1:]
    d, _ = B.storms(work)
    days = B.words(listed)
    x = pd.read_parquet(joined)
    d = d.loc[x.index]
    x["first"], x["second"] = logit(d["first"]), logit(d.second)
    y, day = d.right.to_numpy(), d.day.to_numpy()
    begun = y & (d.minutes.to_numpy() <= 0)
    print(len(d), "rows,", y.sum(), "right,", (y & ~begun).sum(), "of them before the tornado began\n")
    for title, keep in (("all right rows", np.ones(len(d), bool)), ("only tornadoes that haven't begun", ~begun)):
        print(title)
        for p, name, on in (("f", "1 every low scan of the nearest radar", ()), ("s", "2 second radar, on top of 1", ("f",)), ("s", "2 second radar within 130 km, on top of 1", ("f",)), ("a", "3 airport radar, on top of 1", ("f",)), ("a", "3 airport radar within 60 km, on top of 1", ("f",))):
            has = keep & np.isfinite(x[f"{p}_vrot"].to_numpy()) & np.isfinite(x["f_vrot"].to_numpy())
            if "130" in name:
                has &= x[f"{p}_km"].to_numpy() <= 130
            if "60 km" in name:
                has &= x[f"{p}_km"].to_numpy() <= 60
            base = ["second", *(c for q in on for c in columns(q))]
            m = lambda cols: learn(x.loc[has, cols].to_numpy(float), y[has], day[has])
            a, b = m(base), m(base + columns(p))
            print(f"  {name}: {has.sum()} rows; likelihood per 100 right rows {gain(a, b, y[has], day[has], days)}")
            for n in ("vrot", "shear", "max30", "antivrot"):
                print(f"      {n}: {same_chance(x.loc[has, f'{p}_{n}'].to_numpy(float), a, y[has], day[has], days)}")
