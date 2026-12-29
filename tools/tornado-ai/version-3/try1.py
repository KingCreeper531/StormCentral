"""Try 1 (RULE.md, "Try 1, exactly"): do the voices we have miss different tornadoes?
python try1.py <tornado-together's tools> <work: events, warn> <tornado-warned/counted.parquet> [made-up]      made-up: voices without knowledge, a test"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

tools, work, aw = sys.argv[1:4]
made = len(sys.argv) > 4
sys.path.insert(0, f"{tools}/tornado-together")
import rows  # noqa: E402
import count as C  # noqa: E402
import differ as D  # noqa: E402
import judge as J  # noqa: E402

GOAL, DRAWS = 2.7, 20
days = open(f"{tools}/tornado-together/counted/days.txt").read().split()
assert len(days) == 232 and rows.allowed(days) == sorted(days)
truth = C.Truth(work)
w = rows.day_weights(days, work)
W = np.array([w[d] for d in days])
NEED = ["day", "t", "lat", "lon", "east", "north", "id", "score"]
lo = lambda p: np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))


def table(name):
    q = pd.read_parquet(f"{tools}/tornado-together/counted/{name}.parquet")
    return q.assign(day=q.day.astype(str), id=q.id.astype(str), score=lo(q.score.to_numpy(float)))[NEED].reset_index(drop=True)


def before(a):
    d, q, h = a
    tor = truth.near(d)[0]
    m = D.begun(q, h, tor, d)
    got = {j for x in m for j in x[5] if x[0] < tor[j]["t0"]}
    return [j in got for j, x in enumerate(tor) if x["day"] == d], len(m)


def look(q):
    """Right marks at 2.7 a day (weighted), and for every tornado of the days: had before touchdown?"""
    c = C.Counted(truth, days, q)
    h, by = D.threshold(c, W, GOAL), dict(tuple(q.groupby("day")))
    with Pool(4) as p:
        r = p.map(before, [(d, by.get(d, q[:0]), h) for d in days], chunksize=4)
    return float(c.at(GOAL, W[:, None])[1, 0]), np.array([x for a, _ in r for x in a]), sum(n for _, n in r)


def noisy(q, s, seed):
    k = pd.factorize(q.day + q.id + (q.t // 1800).astype(int).astype(str))[0]
    return q.assign(score=q.score + s * np.random.default_rng(seed).standard_normal(k.max() + 1)[k])


def twin(q, right):
    """The least noise at which the starting chance has as many right marks as the voice (mean of four draws)."""
    f = lambda s: np.mean([look(noisy(q, s, 100 + i))[0] for i in range(4)])
    if look(q)[0] <= right:
        return 0.1
    a, b = 0.1, 6.0
    for _ in range(7):
        m = (a * b) ** 0.5
        a, b = (m, b) if f(m) > right else (a, m)
    return (a * b) ** 0.5


one, two, line = (table(n) for n in ("one", "two", "line"))
x = pd.read_parquet(aw)
x["day"], x["id"] = x.day.astype(str), x.id.astype(str)
both = line.merge(x[["day", "t", "lat", "lon", "id", "A", "W"]], on=["day", "t", "lat", "lon", "id"], validate="many_to_one")
both = both.drop_duplicates(["day", "t", "lat", "lon", "id"]).reset_index(drop=True)
print("rows of A and W", len(x), "found in the line", len(both), "without a score", both.A.isna().sum(), both.W.isna().sum(), flush=True)
start = both[NEED]
if made:
    z = np.random.default_rng(5)
    both["A"], both["W"] = noisy(start, 1.0, 7).score, z.standard_normal(len(both))
    two = noisy(one, 1.0, 8)
day_of = np.array([k for k, d in enumerate(days) for q in truth.near(d)[0] if q["day"] == d])
r1, b1, n1 = look(one)
r2, b2, n2 = look(two)
print(f"path 1: {r1:.3f} right a day, {b1.sum()} of {len(b1)} before touchdown, {n1} marks; path 2: {r2:.3f}, {b2.sum()}, {n2}", flush=True)
blocks = J.draws(days)
for name, q, base, miss in (("path 2", two, one, ~b1), ("network A", both.assign(score=both.A)[NEED].dropna(subset="score"), start[both.A.notna()], ~b1 & ~b2), ("network W", both.assign(score=both.W)[NEED].dropna(subset="score"), start[both.W.notna()], ~b1 & ~b2)):
    r, b, n = look(q)
    s = twin(base, r)
    t = [look(noisy(base, s, i)) for i in range(DRAWS)]
    tb = np.mean([y[1] for y in t], 0)
    per = lambda v: np.bincount(day_of[miss], v[miss], len(days))
    have, tw, all_ = per(b * 1.0), per(tb), per(np.ones(len(b)))
    d = 100 * ((have - tw) @ blocks) / np.maximum(all_ @ blocks, 1)
    rich = np.argsort(-all_)[:3]
    k = ~np.isin(np.arange(len(days)), rich)
    print(f"{name}: {r:.3f} right a day, {b.sum()} before touchdown, {n} marks | twin, noise {s:.2f}: {np.mean([y[0] for y in t]):.3f}, {tb.sum():.0f}, {np.mean([y[2] for y in t]):.0f} | "
          f"of {miss.sum()} missed: {have.sum():.0f} and {tw.sum():.1f}, difference {100 * (have - tw).sum() / miss.sum():+.1f} of 100, 90% [{np.percentile(d, 5):+.1f} to {np.percentile(d, 95):+.1f}], "
          f"without the three biggest days {100 * (have - tw)[k].sum() / all_[k].sum():+.1f}", flush=True)
