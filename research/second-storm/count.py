"""
Another storm behind it (PLAN.md, 1).   python count.py <folder> first|second   (the second half is opened once)
"""
import datetime as dt
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
DRAWS = 4000


def load(folder, half, name="visits"):
    days = [d for d in open(f"{HERE}/../hail-size/days-{half}.txt").read().split() if d[5:] != "12-31"]
    a = pd.concat([pd.read_parquet(f"{folder}/{name}-{y}.parquet") for y in range(2016, 2026)], ignore_index=True)
    return prepare(a[a.day.isin(days)])


def prepare(a):
    a = a.copy()
    d = a.day.map({x: dt.date.fromisoformat(x).toordinal() // 5 for x in a.day.unique()}).to_numpy()
    a["block"] = np.unique(d, return_inverse=True)[1]
    return a


def draws(n, seed=1):
    r = np.random.default_rng(seed)
    return np.stack([np.bincount(r.integers(0, n, n), minlength=n) for _ in range(DRAWS)]).astype(np.float32)


def share(hit, block, W, w=None):
    """(of 100, low, high)"""
    w = np.ones(len(block)) if w is None else np.asarray(w, float)
    of = np.bincount(block, w, W.shape[1])
    yes = np.bincount(block, w * np.asarray(hit, float), W.shape[1])
    d = W @ of
    r = 100 * (W @ yes)[d > 0] / d[d > 0]
    return 100 * yes.sum() / of.sum(), *np.percentile(r, [2.5, 97.5])


say = lambda x: f"{x[0]:5.1f} [{x[1]:4.1f}-{x[2]:4.1f}]"


def row(name, a, W, w=None):
    if len(a) < 50 or a.day.nunique() < 10:
        print(f"  {name:34s} {len(a):7d} {a.day.nunique():5d}  too few")
        return None
    x = [share(a.wait <= m, a.block, W, None if w is None else a[w]) for m in (30, 60, 120, 180)]
    print(f"  {name:34s} {len(a):7d} {a.day.nunique():5d}  " + "  ".join(say(y) for y in x))
    return x[2]


def run(a, people=None):
    W = draws(a.block.max() + 1)
    print(f"{len(a):,} visits on {a.day.nunique()} days; still listed afterwards {int(a.listed.sum()):,}")
    q = a[a.listed]
    if people is not None:
        q = q.assign(people=people.people.to_numpy()[q.place], lon=people.lon.to_numpy()[q.place])
    print(f"\n  {'another storm of 1 inch or more':34s} {'visits':>7s} {'days':>5s}  {'within 30 min':^17s}  {'60 min':^17s}  {'TWO HOURS':^17s}  {'180 min':^17s}")
    out = dict(all=row("all", q, W))
    for k in ("alone", "group", "line"):
        out[k] = row(k, q[q.kind == k], W)
        out[k + " n"] = (int((q.kind == k).sum()), q[q.kind == k].day.nunique())
    top = q.day.value_counts().index[0]
    row(f"without {top}", q[q.day != top], W)
    q = q.assign(once=1 / q.groupby(["day", "storm"]).place.transform("size"))
    row("each first storm once", q, W, "once")
    if people is not None:
        row("by people", q, W, "people")
    row("storm ended over the place", a[~a.listed], W)
    row("first had 1.5 inches or more", q[q["size"] >= 1.5], W)
    m = q.day.str[5:7].astype(int)
    parts = [("March to May", m.between(3, 5)), ("June to August", m.between(6, 8)), ("September to February", ~m.between(3, 8))]
    if people is not None:
        parts += [("west of 105", q.lon < -105), ("105 to 95 west", q.lon.between(-105, -95)), ("95 to 85 west", q.lon.between(-95, -85)), ("east of 85", q.lon > -85)]
        h = ((q.end / 3600 + q.lon / 15) % 24)
        parts += [("ends noon to 6 pm, sun time", h.between(12, 18)), ("6 pm to midnight", h > 18), ("midnight to noon", h < 12)]
    for n, w in parts:
        row(n, q[w], W)
    print("\n  1.5 inches or more within two hours:", say(share(q.wait15 <= 120, q.block, W)), "of 100")
    n = q[q.wait <= 120]
    print(f"  the next storm was on the list already when the first had gone: {say(share(n.there, n.block, W))} of 100; then {n.far.quantile(0.25):.0f}, {n.far.median():.0f}, {n.far.quantile(0.75):.0f} km away (quarters); came after {n.wait.quantile(0.25):.0f}, {n.wait.median():.0f}, {n.wait.quantile(0.75):.0f} min")
    print(f"  not counted as another storm, as too near the first: at {100 * (q.same > 0).mean():.1f} of 100 visits; of the visits without another storm {100 * (q.same > 0)[~(q.wait <= 120)].mean():.1f}")
    print("  FAKE, ends dealt out among the day's places:", say(share(q.fake <= 120, q.block, W)), "; without the place's own first visit", say(share(q.fake_other <= 120, q.block, W)))
    return out


def verdict(one, two):
    print("\nMAY THE CARD SAY A NUMBER (within two hours)?")
    for k in ("all", "alone", "group", "line"):
        a, b = one[k], two[k]
        if a is None or b is None:
            print(f"  {k:6s} no: too few")
            continue
        why = [w for w, bad in (("range wider than 10", b[2] - b[1] > 10), ("under 5 of 100", b[0] < 5), ("halves over 3 apart", abs(a[0] - b[0]) > 3), ("under 300 visits or 30 days", k != "all" and (two[k + " n"][0] < 300 or two[k + " n"][1] < 30))) if bad]
        print(f"  {k:6s} {'no: ' + ', '.join(why) if why else 'yes'}   {say(a)} and {say(b)}")
    apart = lambda x: x["alone"] and x["line"] and (x["alone"][2] < x["line"][1] or x["line"][2] < x["alone"][1])
    print("  alone and line apart in both halves:", bool(apart(one) and apart(two)))


if __name__ == "__main__":
    folder, half = sys.argv[1:]
    if half == "second":
        assert not os.path.exists(f"{folder}/opened1"), "the second half has been opened already"
        open(f"{folder}/opened1", "w").write("yes")
    out = run(load(folder, half), pd.read_parquet(f"{folder}/places.parquet"))
    pd.to_pickle(out, f"{folder}/one-{half}.pkl")
    if half == "second":
        verdict(pd.read_pickle(f"{folder}/one-first.pkl"), out)
