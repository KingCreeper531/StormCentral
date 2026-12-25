"""
Small now, large within half an hour (PLAN.md, 2).   python count_grow.py <folder> first|second   (the second half is opened once)
"""
import os
import sys

import numpy as np
import pandas as pd

import count as C

NAMES = ["0.50 or less", "0.75", "1.00"]


def line(name, a, W, cols):
    if len(a) < 300 or a.day.nunique() < 30:
        print(f"  {name:28s} {len(a):8d}  too few")
        return None
    x = [C.share(a[c], a.block, W) for c in cols]
    print(f"  {name:28s} {len(a):8d} {a.day.nunique():5d}  " + "  ".join(C.say(y) for y in x))
    return x


def run(a):
    """a: a row per storm and class; the columns are shares of its moments, so each storm weighs once."""
    W = C.draws(a.block.max() + 1)
    print(f"{a.day.nunique()} days, {len(a):,} storms and classes, {int(a.n.sum()):,} moments")
    cols = ["g15_30", "own15_30", "g15_15", "g15_60", "g10_30", "g20_30", "fake_g15_30"]
    print(f"\n  {'radar now, inches':28s} {'storms':>8s} {'days':>5s}  " + "  ".join(f"{n:^17s}" for n in ("1.5 IN 30 MIN", "by its number", "1.5 in 15 min", "1.5 in 60 min", "1.0 in 30 min", "2.0 in 30 min", "FAKE")))
    out = {}
    for c, n in enumerate(NAMES):
        q = a[a.c == c]
        x = line(n, q, W, cols)
        out[n] = (x and x[0], len(q), q.day.nunique())
    q = a[a.c == 2]
    top = q.groupby("day").g15_30.sum().idxmax()
    print("\n  1.00 now, 1.5 in 30 minutes")
    line(f"without {top}", q[q.day != top], W, cols[:1])
    for k, name in (("up", "bigger than 15 min before"), ("flat", "not bigger"), ("new", "never 1.5 before")):
        z = q[q[f"n_{k}"] > 0]
        line(name, z.assign(s=z[f"g_{k}"] / z[f"n_{k}"]), W, ["s"])
    line("too young to tell", q[(q.n_up == 0) & (q.n_flat == 0)], W, cols[:1])
    m, h = q.day.str[5:7].astype(int), (q.t.astype(float) / 3600 + q.lon / 15) % 24
    for n, w in (("March to May", m.between(3, 5)), ("June to August", m.between(6, 8)), ("September to February", ~m.between(3, 8)), ("west of 105", q.lon < -105), ("105 to 95 west", q.lon.between(-105, -95)), ("95 to 85 west", q.lon.between(-95, -85)), ("east of 85", q.lon > -85), ("noon to 6 pm, sun time", h.between(12, 18)), ("6 pm to midnight", h > 18), ("midnight to noon", h < 12)):
        line(n, q[w], W, cols[:1])
    print("\n  Reports of 1.5 inches or more within 30 minutes, 10,000 people near the storm")
    for c, n in enumerate(NAMES):
        z = a[(a.c == c) & (a.many > 0)]
        print(f"  {n:28s} {len(z):8d}  {100 * (z.rep_many / z.many).mean():.3f} of 100", [round(x, 3) for x in C.share(z.rep_many / z.many, z.block, W)[1:]])
    return out


def verdict(one, two):
    print("\nMAY THE CARD SAY IT?")
    for n in NAMES:
        (a, _, _), (b, k, d) = one[n], two[n]
        why = [w for w, bad in (("range wider than 10", b[2] - b[1] > 10), ("halves over 3 apart", abs(a[0] - b[0]) > 3), ("under 300 storms or 30 days", k < 300 or d < 30)) if bad]
        word = "no: " + ", ".join(why) if why else "with a number" if b[0] >= 5 else "'can grow fast', without a number" if b[0] >= 1 else "nothing (never as good news)"
        print(f"  {n:14s} {C.say(a)} and {C.say(b)}  {word}")


if __name__ == "__main__":
    folder, half = sys.argv[1:]
    if half == "second":
        assert not os.path.exists(f"{folder}/opened2"), "the second half has been opened already"
        open(f"{folder}/opened2", "w").write("yes")
    out = run(C.load(folder, half, "grow"))
    pd.to_pickle(out, f"{folder}/two-{half}.pkl")
    if half == "second":
        verdict(pd.read_pickle(f"{folder}/two-first.pkl"), out)
