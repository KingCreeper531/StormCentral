"""
Try 2 (TRY-2.md): the four points and the line through them.   RADAR=… python try2_count.py <folder of try2_rows.py pack> <out of try2_learn.py>
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.environ["RADAR"], "..", "tornado-ahead"))
import pairs as P  # noqa: E402

P.NEAR = 0.2
SEEDS = tuple(map(int, os.environ.get("SEEDS", "123")))
POINTS, BEYOND, GOAL = (8, 4, 2, 1), 1.49, 14.0
lab = lambda p: np.log(p / (1 - p))


def parts(m, z):
    """Pairs of one yes and one no of the same fold, the same chance of "without": for the network, and for that chance itself."""
    m = m.reset_index(drop=True)
    key = np.where(m.y == 1, m.who.astype(str), m.day + "/" + m.storm.astype(str) + "/" + (m.t // 1800).astype(int).astype(str))
    w = 1 / pd.Series(key).groupby(key).transform("size").to_numpy()
    first = min(pd.Timestamp(d) for d in m.day.unique())
    block, fold = ((pd.to_datetime(m.day) - first).dt.days // P.BLOCK).to_numpy(), m.day.map(P.fold).to_numpy()
    base, y = lab(m.without.clip(1e-5, 1 - 1e-5).to_numpy(float)), (m.y == 1).to_numpy()
    need = lambda i, j: fold[j] == fold[i]
    return [P.wins(base, v, y, w, block, need) for v in (z, base)], block.max() + 1


def lead(m, zs, times):
    """Mean of the draws, less the old line's own share: middle, and one for each column of times."""
    a = [parts(m, z) for z in zs]
    one = np.ones((a[0][1], 1))
    f = lambda t: np.mean([P.share(n, t) - P.share(o, t) for (n, o), _ in a], 0)
    return float(f(one)[0]), np.concatenate([f(times[:, k : k + 500]) for k in range(0, times.shape[1], 500)])


def line(v):
    """Weights 1, 2, 4, 8; across: doublings of days."""
    x, w = np.array([-3.0, -2, -1, 0]), np.array([1.0, 2, 4, 8])
    X = np.c_[np.ones(4), x]
    b = np.linalg.solve((X * w[:, None]).T @ X, (X * w[:, None]).T @ np.asarray(v))
    return b[0] + b[1] * BEYOND, b[1]


def kept(out, p, s, f, way):
    """The network with the lower loss on the left-out fold, or that of one way."""
    if p == 1:
        return f"{out}/same/1-{s}-{f}.parquet"
    if way is None:
        way = min(("same", "own"), key=lambda h: min(json.load(open(f"{out}/{h}/{p}-{s}-{f}.json"))["loss"]))
    return f"{out}/{way}/{p}-{s}-{f}.parquet"


def load(folder, out, way=None):
    m = pd.read_parquet(f"{folder}/rows.parquet")
    got = {}
    for p in POINTS:
        got[p] = []
        for s in SEEDS:
            q = pd.concat([pd.read_parquet(kept(out, p, s, f, way)) for f in range(5)])
            z = m[["day", "row"]].merge(q, on=["day", "row"], how="left", validate="one_to_one")["T"].to_numpy(float)
            assert np.isfinite(z).all()
            got[p].append(z)
    return m, got


def say(m, got, k, name, draws=P.DRAWS):
    m = m[k]
    y = m.y == 1
    print(f"\n{name}: {y.sum()} rows with a tornado to come ({m[y].who.nunique()} tornadoes, {m[y].day.nunique()} days), {(~y).sum()} without")
    n = parts(m, got[1][0][k])[1]
    times, v = P.drawn(n, draws=draws), {}
    for p in POINTS:
        v[p] = lead(m, [z[k] for z in got[p]], times)
        q = np.percentile(v[p][1], [0.5, 5, 95, 99.5])
        single = [round(lead(m, [z[k]], times[:, :1])[0], 1) for z in got[p]]
        print(f"  1/{p} of the days: {v[p][0]:+.1f}   90% {q[1]:+.1f} to {q[2]:+.1f}   99% {q[0]:+.1f} to {q[3]:+.1f}   each draw {single}")
    mid = [v[p][0] for p in POINTS]
    at, step = line(mid)
    many = np.array([line(c)[0] for c in np.array([v[p][1] for p in POINTS]).T[:2000]])
    print(f"  line: {step:+.1f} a doubling, {at:+.1f} at 2.8 times the tornadoes (90% {np.percentile(many, 5):+.1f} to {np.percentile(many, 95):+.1f})")
    print(f"  all less half {mid[3] - mid[2]:+.1f} (2 asked), half less a quarter {mid[2] - mid[1]:+.1f} (above 0), line {at:+.1f} ({GOAL:+.0f} asked):", "GOES ON" if mid[3] - mid[2] >= 2 and mid[2] > mid[1] and at >= GOAL else "NO")
    return mid


if __name__ == "__main__":
    m, got = load(*sys.argv[1:])
    j, l = m.judge.to_numpy(), m.learn.to_numpy()
    say(m, got, j, "NEAR THE MARKS (this decides)")
    big = m[j & (m.y == 1).to_numpy()].groupby("day").who.nunique().nlargest(3).index
    say(m, got, j & ~m.day.isin(big).to_numpy(), f"without the three biggest days {list(big)}", 2000)
    say(m, got, l & m.y.ge(0).to_numpy(), "all left-out examples from 0.02049 on", 2000)
    for way, name in (("same", 'as many steps as "all"'), ("own", "25 passes over its own days")):
        say(m, load(*sys.argv[1:], way)[1], j, f"near the marks, small points learned only one way: {name}", 2000)
