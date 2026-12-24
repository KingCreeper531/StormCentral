"""
The one count on my check days (ROUNDS.md, "The count on the check days"): idea 6 for wind against NOAA's version 3.

  python check.py <tables> <scores folder> <list of the 147 days> <list of the check days>

The parts were learned without the check days and the 3 days around them; so is the curve that joins them.
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow.parquet as pq
from sklearn.linear_model import LogisticRegression

import both as B
import count as C
import learn as L
import noaa as N
import reports as R
import train as T  # noqa: E402


def three(tables, scores, day):
    """The three log odds of each row with version 3, in order: NOAA, idea 4, idea 1."""
    q = pq.read_table(f"{tables}/{day}.parquet", columns=["_3hail", "_3wind", "_wind"]).to_pandas()
    a, b = (pd.read_parquet(f"{scores}/{i}/{day}.parquet").wind.to_numpy() for i in ("past", "all"))
    ok, noaa = q._3hail.notna().to_numpy(), q._3wind.to_numpy()
    z = np.stack([B.odds(noaa), B.odds(np.where(np.isnan(a), noaa, a)), B.odds(b)], 1)
    return z[ok], (q._wind <= 60).to_numpy()[ok]


def one(a):
    tables, day, said, grid = a
    q = N.load(tables, day, 3)
    D = C.Day(q, pd.read_parquet(f"{tables}/owned-{day}.parquet"), R.O.begins(day))
    n = {k: (D.count(q.wind, N.LEVELS["noaa"], k, 60), D.count(said, grid, k, 60)) for k in ("wind", "gust")}
    return n, eval(pq.read_schema(f"{tables}/{day}.parquet").metadata[b"reports"])["wind"]


if __name__ == "__main__":
    tables, scores, learned, listed = sys.argv[1:5]
    before, days = open(learned).read().split(), sorted(open(listed).read().split())
    assert set(days) <= L.CHECK and not set(before) & L.CHECK
    known, said = {d: three(tables, scores, d) for d in before}, {}
    for f in sorted({T.fold(d) for d in days}):
        may = [d for d in before if T.apart(d, f)]
        lr = LogisticRegression(alpha=1e-6).fit(np.concatenate([known[d][0] for d in may]), np.concatenate([known[d][1] for d in may]))
        for d in days:
            if T.fold(d) == f:
                z = three(tables, scores, d)[0]
                said[d] = 100 * lr.predict_proba(z)[:, 1] if len(z) else np.zeros(0)
    grid = np.unique(np.quantile(np.concatenate(list(said.values())), 1 - np.geomspace(0.1, 0.00002, 60)))
    with Pool(3) as p:
        got = p.map(one, [(tables, d, said[d], grid) for d in days])
    rep, w = np.array([g[1] for g in got], float), np.ones(len(days))
    W, rest = C.draws(days), np.setdiff1d(np.arange(len(days)), np.argsort(-rep, kind="stable")[:3])
    print(len(days), "check days,", int(rep.sum()), "wind reports")
    for title, j in (("all", np.arange(len(days))), ("2023", np.array([i for i, d in enumerate(days) if d < "2024"])), ("live", np.array([i for i, d in enumerate(days) if d > "2024"]))):
        print("\n", title, len(j), "days")
        for k in ("wind", "gust"):
            noaa, mine = (np.stack([g[0][k][i] for g in got], -1)[..., j] for i in (0, 1))
            goal = np.stack([g[0]["wind"][0] for g in got], -1)[0, list(N.LEVELS["noaa"]).index(50)][j].sum()
            (a, ok), (b, _) = C.at_marks(mine, w[j], goal), C.at_marks(noaa, w[j], goal)
            d = np.zeros(len(days))
            d[j] = a[1] - b[1]
            for name, i in (("", j), ("without the 3 biggest days ", np.intersect1d(j, rest))):
                draw = (d[i] @ W[i]) / np.maximum(W[i].sum(0), 1e-9)
                print(f"  {k} {name}: at {goal / len(j):.1f} marks a day right {100 * a[1].sum() / goal:.1f} to NOAA's {100 * b[1].sum() / goal:.1f} of 100; a day {d[i].mean():+.3f}, 90% {[round(v, 3) for v in C.between(draw, 90)]}, 99% {[round(v, 3) for v in C.between(draw, 99)]}{'' if ok else ' (levels too few)'}")
