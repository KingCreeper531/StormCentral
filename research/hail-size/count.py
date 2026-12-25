"""
The three questions of PLAN.md.   python count.py <folder> first|second   (the second half is opened once)
"""
import datetime as dt
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = ["up to 0.75", "1.00", "1.25-1.50", "1.75-2.00", "2.25-2.75", "3.00 and more"]
EDGES = [0.9, 1.1, 1.6, 2.1, 2.9]
DRAWS, PEOPLE, BIG = 4000, 10_000, 1.5


def load(folder, half):
    days = [d for d in open(f"{HERE}/days-{half}.txt").read().split() if d[5:] != "12-31"]
    a, l = [pd.concat([pd.read_parquet(f"{folder}/{n}-{y}.parquet") for y in range(2016, 2026)], ignore_index=True) for n in ("table", "lost")]
    return prepare(a[a.day.isin(days)]), l[l.day.isin(days)]


def prepare(a):
    a = a.copy()
    a["c"] = np.searchsorted(EDGES, a["size"].to_numpy(float))
    d = a.day.map({x: dt.date.fromisoformat(x).toordinal() // 5 for x in a.day.unique()}).to_numpy()
    a["block"] = np.unique(d, return_inverse=True)[1]
    a["name"] = a.day + "/" + a.storm.astype(str)
    return a


def draws(n, seed=1):
    r = np.random.default_rng(seed)
    return np.stack([np.bincount(r.integers(0, n, n), minlength=n) for _ in range(DRAWS)]).astype(np.float32)


def found(q, W):
    """Reports of the half hours q (with weight w): too large, middle, 1 in 10, each with its 95% range."""
    v, i = np.unique(np.round(q.ground.to_numpy(float), 2), return_inverse=True)
    m = np.zeros((W.shape[1], len(v)))
    np.add.at(m, (q.block.to_numpy(), i), q.w.to_numpy())
    low = np.zeros((W.shape[1], 2))
    np.add.at(low, (q.block.to_numpy(), (q.ground.to_numpy(float) <= q["size"].to_numpy(float) - 0.245).astype(int)), q.w.to_numpy())

    def three(w):
        c = np.cumsum(w @ m, 1)
        s = w @ low
        ok = c[:, -1] > 0
        c, s = c[ok] / c[ok, -1:], s[ok]
        return 100 * s[:, 1] / s.sum(1), v[(c < 0.5 - 1e-9).sum(1)], v[(c < 0.9 - 1e-9).sum(1)]
    one, many = three(np.ones((1, W.shape[1]))), three(W)
    return [(x[0], *np.percentile(y, [2.5, 97.5])) for x, y in zip(one, many)]


def weigh(q):
    return q.assign(w=1 / q.groupby("name").ground.transform("size"))


def table(q, W, title):
    print(f"\n{title}\n{'radar, inches':14s} {'storms':>6s} {'days':>5s} {'too large, of 100':>20s} {'usual':>18s} {'1 in 10 above':>18s}")
    out = {}
    for c, n in enumerate(NAMES):
        x = q[q.c == c]
        if x.name.nunique() < 20:
            print(f"{n:14s} {x.name.nunique():6d}")
            continue
        f = found(x, W)
        out[c] = (x.name.nunique(), x.day.nunique(), *f)
        print(f"{n:14s} {out[c][0]:6d} {out[c][1]:5d} {f[0][0]:7.1f} [{f[0][1]:4.1f}-{f[0][2]:4.1f}] {f[1][0]:7.2f} [{f[1][1]:.2f}-{f[1][2]:.2f}] {f[2][0]:7.2f} [{f[2][1]:.2f}-{f[2][2]:.2f}]")
    return out


def share(hit, of, W):
    """hit and of: numbers per block."""
    d = W @ of
    r = 100 * (W @ hit)[d > 0] / d[d > 0]
    return f"{100 * hit.sum() / of.sum():.2f} of 100 [{np.percentile(r, 2.5):.2f}-{np.percentile(r, 97.5):.2f}] ({int(hit.sum())} of {int(of.sum())})"


def danger(a, l, W):
    n = W.shape[1]
    per = lambda x: np.bincount(x.block, minlength=n).astype(float)
    print(f"\n3. THE DANGEROUS SIDE: {BIG} inches or more on the ground")
    a = a.assign(hit=a.ground >= BIG, strict=(a.ground >= BIG) & (a.beside < 1))
    for people in (PEOPLE, 100_000):
        print(f"  storms with a half hour over {people:,} people, by the radar's size then:")
        for c, name in enumerate(NAMES):
            g = a[(a.c == c) & (a.people >= people)].groupby("name").agg(block=("block", "first"), hit=("hit", "any"), strict=("strict", "any"), any=("ground", "count"))
            print(f"    {name:14s} {share(per(g[g.hit]), per(g), W)}; strict {share(per(g[g.strict]), per(g), W)}; any hail report {share(per(g[g['any'] > 0]), per(g), W)}")
    b = a[a.hit]
    print("  half hours with such a report at which the radar showed 0.75 or less:", share(per(b[b.c == 0]), per(b), W), "; strict", share(per(b[(b.c == 0) & b.strict]), per(b), W))
    low, x = a[(a.c == 0) & a.hit], (l["size"] >= BIG)
    print("  sizes on the ground there:", low.ground.describe().round(2).to_dict())
    print(f"  reports of that size without a listed storm: {int(x.sum())}")


def fake(q, W, seed=2):
    """The day's reports dealt out again among its storms with a report."""
    r = np.random.default_rng(seed)
    g = q.ground.to_numpy(float).copy()
    for i in q.groupby("day").indices.values():
        g[i] = g[r.permutation(i)]
    return q.assign(ground=g)


def usable(one, two):
    print("\nWHICH CLASSES MAY BE USED (second half beside the first)")
    before, good = None, []
    for c, n in enumerate(NAMES):
        if c not in one or c not in two:
            print(f"  {n:14s} no: too few")
            continue
        a, b = one[c], two[c]
        why = [w for w, bad in (("under 100 storms", b[0] < 100), ("under 30 days", b[1] < 30), ("usual size moved", abs(a[3][0] - b[3][0]) > 0.2501), ("1 in 10 moved", abs(a[4][0] - b[4][0]) > 0.5001), ("smaller than the class below", before is not None and (b[3][0] < before[0] or b[4][0] < before[1]))) if bad]
        before = (b[3][0], b[4][0])
        good += [] if why else [c]
        print(f"  {n:14s} {'no: ' + ', '.join(why) if why else 'yes'}")
    return good


def run(a, l):
    W = draws(a.block.max() + 1)
    print(f"{a.day.nunique()} days, {W.shape[1]} blocks, {a.name.nunique():,} storms, {len(a):,} half hours; with a report {a.ground.notna().sum():,}, of these with enough people {(a.ground.notna() & (a.people >= PEOPLE)).sum():,}")
    q = weigh(a[a.ground.notna() & (a.people >= PEOPLE)])
    out = table(q, W, "1 AND 2. ALL")
    table(q[q.day != q.groupby("day").w.sum().idxmax()], W, "Without the day with the most storms: " + q.groupby("day").w.sum().idxmax())
    table(fake(q, W), W, "FAKE: the day's reports dealt out again")
    table(weigh(q[q.people >= 100_000]), W, "Over 100,000 people")
    table(weigh(q[q.places >= 5]), W, "Reports from five places or more")
    m = q.day.str[5:7].astype(int)
    for t, w in (("March to May", m.between(3, 5)), ("June to August", m.between(6, 8)), ("September to February", ~m.between(3, 8)), ("West of 105", q.lon < -105), ("105 to 95 west", q.lon.between(-105, -95)), ("95 to 85 west", q.lon.between(-95, -85)), ("East of 85", q.lon > -85), ("10 to 60 km from the radar", q.km < 60), ("60 to 120 km", q.km.between(60, 120)), ("120 to 200 km", q.km > 120), ("By day", q.sun > 0), ("At night", q.sun <= 0)):
        table(weigh(q[w]), W, t)
    danger(a, l, W)
    return out


if __name__ == "__main__":
    folder, half = sys.argv[1:]
    if half == "second":
        assert not os.path.exists(f"{folder}/opened"), "the second half has been opened already"
        open(f"{folder}/opened", "w").write("yes")
    out = run(*load(folder, half))
    pd.to_pickle(out, f"{folder}/{half}.pkl")
    if half == "second":
        usable(pd.read_pickle(f"{folder}/first.pkl"), out)
