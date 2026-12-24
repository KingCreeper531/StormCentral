"""
The gate of PLAN.md: at the same chance of path 2, do numbers about the line tell places with a tornado from others on lines?

  python gate.py power <places folder> <lines folder> <days.txt>     how small an effect it can see, with made-up tornadoes; the truth isn't read
  python gate.py look <places folder> <lines folder> <days.txt>      the look itself, once

The curve and the fit are those of tools/tornado-sky/gate.py (branch tornado-sky).
"""
import datetime as dt
import glob
import sys
from math import erfc, sqrt
from multiprocessing import Pool

import numpy as np
import pandas as pd

DRAWS = 1000
KNOT = 0.514444
# Number → the direction expected beforehand (0: none named).
EXPECT = {"1 shear 0-3 km across": 1, "2 shear 0-3 km along": -1, "3 shear 0-1 km across": 1, "4 out of balance": -1, "5 bulge": 1, "6 faster than neighbours": 1, "7 rain behind": -1, "8 distance to the end": 0, "9 how many of the three": 1}


def nine(q):
    across = lambda u, v: u * q["ne"] + v * q.nn
    s3, s1 = across(q.us3, q.vs3), across(q.us1, q.vs1)
    along = abs(q.us3 * q.nn - q.vs3 * q["ne"])
    # The cold air's speed: how fast the front goes against the wind at the ground ahead of it (Rotunno, Klemp and Weisman 1988).
    # The front's speed over the ground across itself, limited to what lines do.
    cold = q.goes.clip(0, 40) * (q.we * q["ne"] + q.wn * q.nn) - across(q.u10, q.v10)
    gap = cold - s3
    known = s3.notna() & gap.notna() & q.bulge.notna() & q.faster.notna()
    three = (s3 >= 30 * KNOT).astype(int) + (abs(gap) <= 5).astype(int) + ((q.bulge >= 5) | (q.faster >= 3)).astype(int)
    return pd.DataFrame(dict(zip(EXPECT, (s3, along, s1, abs(gap), q.bulge, q.faster, q.behind, np.log(q.end + 5), three.where(known)))))


def even(v):
    """Ranks as a bell curve, so that single wild values say no more than their order; equal values stay equal."""
    from scipy.stats import norm

    r = pd.Series(v).rank().to_numpy()
    s = norm.ppf((r - 0.5) / np.isfinite(v).sum())
    return (s - np.nanmean(s)) / np.nanstd(s)


def curve(p):
    z = np.log(p / (1 - p))
    k = np.quantile(z, [0.2, 0.4, 0.6, 0.8, 0.95])
    return np.stack([np.ones(len(z)), z, *(np.maximum(z - a, 0) for a in k)], 1)


def fit(X, y, w, b=None, steps=12):
    b = np.zeros(X.shape[1]) if b is None else b.copy()
    for _ in range(steps):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30)))
        s = np.linalg.solve((X * (w * p * (1 - p))[:, None]).T @ X + 1e-3 * np.eye(len(b)), X.T @ (w * (y - p)) - 1e-3 * b)
        b += s
        if abs(s).max() < 1e-6:
            break
    return b


def odds(v, p, y, day, draws=DRAWS, seed=0):
    """Log odds ratio for one standard deviation more, beside the chance, and its values over blocks of 5 days drawn again."""
    ok = np.isfinite(v)
    X = np.c_[curve(np.clip(p[ok], 1e-4, 0.999)), even(v[ok])]
    y = y[ok].astype(float)
    b = fit(X, y, np.ones(len(y)))
    block = pd.factorize(np.array([dt.date.fromisoformat(d).toordinal() // 5 for d in day[ok]]))[0]
    n, r = block.max() + 1, np.random.default_rng(seed)
    return b[-1], np.array([fit(X, y, r.multinomial(n, np.full(n, 1 / n))[block].astype(float), b, 6)[-1] for _ in range(draws)]), int(y.sum()), len(y)


def rows(lines, days):
    q = pd.concat([pd.read_parquet(f"{lines}/{d}.parquet") for d in days])
    q = q[(q.kind == "line") & q.front.between(-10, 25)].reset_index(drop=True)
    return q


def _odds(a):
    return odds(*a)


def power(q, times=int(sys.argv[5]) if len(sys.argv) > 5 else 200):
    """Made-up tornadoes: a piece of a track of 30 minutes has one or not, by its chance, and whole days are richer or poorer than said."""
    V, r = nine(q), np.random.default_rng(7)
    piece = pd.factorize(q.day + "_" + q.track.astype(str) + "_" + (q.time // 1800).astype(str))[0]
    p = q.blend.clip(0, 0.9).to_numpy(float)
    mean = np.bincount(piece, p) / np.bincount(piece)
    day = pd.factorize(q.day)[0]
    first = pd.Series(day).groupby(piece).first().to_numpy()
    spread, hits, jobs = {c: [] for c in V}, [], []
    for k in range(times):
        f = np.exp(r.normal(0, 0.7, day.max() + 1) - 0.245)
        y = (r.random(len(mean)) < np.clip(mean * f[first], 0, 1))[piece]
        hits.append(y.sum())
        jobs += [(V[c].to_numpy(float), p, y, q.day.to_numpy(), 0) for c in V]
    with Pool(4) as P:
        got = P.map(_odds, jobs, chunksize=4)
    for i, g in enumerate(got):
        spread[list(V)[i % V.shape[1]]].append(g[0])
    print(len(q), "rows,", q.day.nunique(), "days; made-up right rows", int(np.mean(hits)))
    for c, s in spread.items():
        se = np.std(s)
        print(f"{c:26s} known in {100 * V[c].notna().mean():.0f} of 100 rows; middle of the odds ratios {np.exp(np.mean(s)):.2f}; found 4 times in 5 from {np.exp((2.773 + 0.842) * se):.2f} (alone {np.exp((1.96 + 0.842) * se):.2f})")


def look(q, places, days):
    t = pd.concat([pd.read_parquet(f, columns=["day", "row", "right", "minutes_to_it"]) for f in glob.glob(f"{places}/places-*.parquet")])
    q = q.merge(t[t.day.isin(days)], on=["day", "row"], validate="1:1", how="left")
    assert q.right.notna().all()
    q["right"] = q.right.astype(bool)
    print(len(days), "days,", q.day.nunique(), "with places on lines;", len(q), "rows,", int(q.right.sum()), "right")
    q = q[~q.right | q.minutes_to_it.between(0, 30)].reset_index(drop=True)
    print("without tornadoes already begun:", len(q), "rows,", int(q.right.sum()), "right, on", q[q.right].day.nunique(), "days")
    V, p, y, d = nine(q), q.blend.to_numpy(float), q.right.to_numpy(), q.day.to_numpy()
    mixed = np.random.default_rng(1).permutation(sorted(days))
    half = np.isin(d, mixed[: len(days) // 2])
    jobs = [(V[c].to_numpy(float)[k], p[k], y[k], d[k], n) for c in V for k, n in ((np.ones(len(q), bool), DRAWS), (half, 1), (~half, 1))]
    with Pool(4) as P:
        got = P.map(_odds, jobs, chunksize=1)
    res = {c: got[3 * i : 3 * i + 3] for i, c in enumerate(V)}
    pv = {c: erfc(abs(r[0][0]) / r[0][1].std() / sqrt(2)) for c, r in res.items()}
    worst, holm = 0, {}
    for i, c in enumerate(sorted(pv, key=pv.get)):
        holm[c] = worst = max(worst, min(1, pv[c] * (len(pv) - i)))
    for c, ((b, s, n, m), a, z) in res.items():
        lo, hi = np.exp(np.percentile(s, [2.5, 97.5]))
        out = holm[c] < 0.05 and abs(b) >= np.log(1.15) and a[0] * z[0] > 0
        right_way = EXPECT[c] == 0 or b * EXPECT[c] > 0
        print(f"{c:26s} odds ratio {np.exp(b):.2f} [{lo:.2f} to {hi:.2f}], p {pv[c]:.4f}, after Holm {holm[c]:.3f}; halves {np.exp(a[0]):.2f} {np.exp(z[0]):.2f}; found 4 times in 5 from {np.exp(3.615 * s.std()):.2f}; {n} right of {m} rows  {'STANDS OUT' + ('' if right_way else ', the wrong way') if out else ''}")


if __name__ == "__main__":
    what, places, lines, listed = sys.argv[1:5]
    days = open(listed).read().split()
    q = rows(lines, days)
    power(q) if what == "power" else look(q, places, days)
