"""
Does the range keep its word, and what can be found?   python sim.py <folder>
200 made-up sets each with 0, -5 and -10 points put in for the night, on the first half's own tornadoes. All tornadoes of a day share
the same luck, as strongly as in the first half. Counted: how often the closed half's rule would say "yes" (without the first half's part).
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import count as C

SETS, C.DRAWS = 200, 600
g = lambda z: 1 / (1 + np.exp(-z))


def together(y, p, day):
    """How alike tornadoes of a day are, beyond what's held equal: the mean product of their misses, over what single ones have."""
    e = pd.Series((y - p) / np.sqrt(p * (1 - p)))
    s = e.groupby(day).agg(["sum", "size"])
    q = (e ** 2).groupby(day).sum()
    n = (s["size"] * (s["size"] - 1)).sum()
    return ((s["sum"] ** 2 - q).sum()) / n


def one(x):
    seed, shift = x
    r = np.random.default_rng(seed)
    y = r.random(len(A)) < g(BASE + shift * NIGHT + SD * r.standard_normal(DAY.max() + 1)[DAY])
    a = A.assign(min5=y)
    W = C.draws(A.block.max() + 1, seed + 10_000)
    o = C.equal(a, "min5", W)
    o["matched"] = C.matched(a, "min5", W[:2])[0]
    o["without"] = C.equal(a[a.day != TOP], "min5", None, many=False)
    return o["number"], o["low"], o["high"], C.answer(o, dict(number=-1.0), False), C.answer(o, dict(number=1.0), False)


if __name__ == "__main__":
    A = C.prepare(pd.read_parquet(f"{sys.argv[1]}/tornadoes-first.parquet"))
    NIGHT, DAY = A.night.to_numpy(float), A.groupby("day").ngroup().to_numpy()
    TOP = A[A.night].day.value_counts().index[0]
    X = C.design(A, C.HELD)
    b = C.fit(X, A.min5.to_numpy(float), np.ones(len(A)))
    p = g(X @ b)
    real = together(A.min5.to_numpy(float), p, DAY)
    b[1] = 0  # no difference at night
    r = np.random.default_rng(0)
    best = None
    for SD in np.arange(0, 3.01, 0.1):
        BASE = (X @ b) * np.sqrt(1 + 0.346 * SD ** 2)  # keeps the shares as they are when the days differ
        m = np.mean([together((r.random(len(A)) < g(BASE + SD * r.standard_normal(DAY.max() + 1)[DAY])).astype(float), g(X @ b), DAY) for _ in range(20)])
        if best is None or abs(m - real) < best[0]:
            best = (abs(m - real), SD, m)
    SD = best[1]
    BASE = (X @ b) * np.sqrt(1 + 0.346 * SD ** 2)
    print(f"tornadoes of a day alike: {real:.3f} in the first half, {best[2]:.3f} in the made-up sets (spread of days {SD:.1f})")
    z = r.standard_normal((400, 1)) * SD
    n = NIGHT > 0
    put = lambda s: 100 * (g(BASE[n] + s + z).mean() - g(BASE[n] + z).mean())
    for want in (0, -5, -10):
        s = np.linspace(-3, 0, 301)
        shift = 0.0 if want == 0 else s[np.argmin([abs(put(v) - want) for v in s])]
        with Pool(4) as pool:
            o = pool.map(one, [(k, shift) for k in range(SETS)], chunksize=5)
        x = np.array([q[:3] for q in o], float)
        true = put(shift)
        yes = sum(q[3].startswith("yes") for q in o) + (sum(q[4].startswith("better") for q in o) if want == 0 else 0)
        none = sum(q[3].startswith("no diff") for q in o)
        print(f"put in {true:+5.1f}: found {x[:, 0].mean():+5.1f} on average; the range holds the truth {100 * ((x[:, 1] <= true) & (true <= x[:, 2])).mean():.1f} of 100; half a range is {np.mean(x[:, 2] - x[:, 1]) / 2:.1f} points; 'yes' or 'better' {100 * yes / SETS:.1f} of 100, 'no difference' {100 * none / SETS:.1f}", flush=True)
