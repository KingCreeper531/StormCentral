"""
The gate of PLAN.md: does a number separate places with a tornado from others at the same chance?

  python gate.py <columns folder> <places.parquet> <list of days> [number of days] [chance column]
"""
import datetime as dt
import sys

import numpy as np
import pandas as pd

DRAWS = 1000


def eight(x):
    rate = lambda a, m: a / m
    with np.errstate(all="ignore"):
        return pd.DataFrame({
            "1 flashes, 10 min": np.log1p(x.g_n15_0_5 + x.g_n15_5_10),
            "2 their growth": np.log((rate(x.g_n15_0_5, 5) + 0.2) / (rate(x.g_n15_5_10 + x.g_n15_10_20 / 2, 10) + 0.2)),
            "3 mean area": x.g_area,
            "4 mean energy": x.g_energy,
            "5 coldest top": x.c_min15,
            "6 change in 15 min": x.c_min15 - x.c_min15_15,
            "7 overshooting": x.c_min15 - x.c_ring,
            "8 warm spot": x.c_warm25 - x.c_min15,
        })


def curve(p):
    """The chance as a smooth curve: its log odds, and hinges at five of its quantiles."""
    z = np.log(p / (1 - p))
    k = np.quantile(z, [0.2, 0.4, 0.6, 0.8, 0.95])
    return np.stack([np.ones(len(z)), z, *(np.maximum(z - a, 0) for a in k)], 1)


def fit(X, y, w, b=None, steps=12):
    b = np.zeros(X.shape[1]) if b is None else b.copy()
    for _ in range(steps):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30)))
        g = X.T @ (w * (y - p)) - 1e-3 * b
        h = (X * (w * p * (1 - p))[:, None]).T @ X + 1e-3 * np.eye(len(b))
        s = np.linalg.solve(h, g)
        b += s
        if abs(s).max() < 1e-6:
            break
    return b


def odds(v, q, draws=DRAWS, seed=0, extra=None):
    """Log odds ratio for one standard deviation more, beside the chance, and its values over blocks of 5 days drawn again."""
    ok = np.isfinite(v)
    v, q = v[ok], q[ok]
    y, w = q.right.to_numpy(float), np.ones(len(q))
    s = (v - v.mean()) / v.std()
    X = np.c_[curve(np.clip(q.p.to_numpy(float), 1e-4, 0.999)), s]
    if extra is not None:
        X = np.c_[X[:, :-1], extra[ok], s]
    b = fit(X, y, w)
    block = pd.factorize(q.day.map(lambda d: dt.date.fromisoformat(d).toordinal() // 5))[0]
    r = np.random.default_rng(seed)
    out = [fit(X, y, r.multinomial(block.max() + 1, np.full(block.max() + 1, 1 / (block.max() + 1)))[block] * w, b, 6)[-1] for _ in range(draws)]
    return b[-1], np.array(out), int(y.sum()), len(y)


def load(folder, places, days, chance="blend", least=0.01):
    q = pd.read_parquet(places, filters=[("day", "in", days)])
    q["p"] = q[chance]
    q = q[q.p >= least]
    x = pd.concat([pd.read_parquet(f"{folder}/{d}.parquet") for d in sorted(set(q.day))])
    return q.merge(x, on=["day", "row"], validate="1:1").reset_index(drop=True)


if __name__ == "__main__":
    folder, places, listed = sys.argv[1:4]
    days = open(listed).read().split()[: int(sys.argv[4]) if len(sys.argv) > 4 else 60]
    q = load(folder, places, days, *(sys.argv[5:6]))
    print(len(days), "days,", q.day.nunique(), "with places;", len(q), "rows,", int(q.right.sum()), "right")
    # "Begins in the next 30 minutes": places whose tornado is already on the ground say nothing here.
    q = q[~q.right | q.minutes_to_it.between(0, 30)].reset_index(drop=True)
    print("without tornadoes already begun:", len(q), "rows,", int(q.right.sum()), "right")
    V = eight(q)
    half = q.day.isin(days[: len(days) // 2]).to_numpy()
    res = {}
    for c in V:
        v = V[c].to_numpy(float)
        b, d, n, m = odds(v, q)
        h = [odds(v[k], q[k], 1)[0] for k in (half, ~half)]
        res[c] = b, d, h, n, m
    # Holm over the eight: two-sided p from the draws' normal spread.
    from math import erfc, sqrt

    p = {c: erfc(abs(b) / d.std() / sqrt(2)) for c, (b, d, *_) in res.items()}
    order, worst = sorted(p, key=p.get), 0
    for i, c in enumerate(order):
        worst = max(worst, min(1, p[c] * (len(p) - i)))
        res[c] += (worst,)
    for c, (b, d, h, n, m, ph) in res.items():
        lo, hi = np.exp(np.percentile(d, [2.5, 97.5]))
        out = ph < 0.05 and (np.exp(b) >= 1.15 or np.exp(b) <= 0.87) and h[0] * h[1] > 0
        print(f"{c:20s} odds ratio {np.exp(b):.2f} [{lo:.2f} to {hi:.2f}], p {p[c]:.4f}, after Holm {ph:.3f}; halves {np.exp(h[0]):.2f} {np.exp(h[1]):.2f}; {n} right of {m} rows  {'STANDS OUT' if out else ''}")
