"""
Fake 2 of PLAN.md, "merely getting stronger": among the swirls without a tornado, the event is that a swirl reaches the middle
strength of tornado swirls within the 8 to 13 minutes after zero (not reached before). The four signs at zero, event against the rest.
That fake is small, so the same question is also asked in all sets: do the signs still tell the tornado's swirl apart when the strength
each swirl reaches just before the tornado (and its largest up to then) is accounted for? A sign that only announces strength then ends at 1.

  python getting.py <signs.parquet> <follow folder> <out folder of sets.py> <eye.csv> [signs with later.parquet] [table: writes only that, prints no result]
"""
import json
import os
import sys

import numpy as np
import pandas as pd

from main import BASE, NAME, SIGNS, go, say
from sets import sets

if __name__ == "__main__":
    d = pd.read_parquet(sys.argv[1])
    Q, _ = sets(sys.argv[3], dict(zip(*pd.read_csv(sys.argv[4])[["n", "eye"]].values.T)))
    got = {}
    for r, o, t in Q:
        f = f"{sys.argv[2]}/{r['n']:04d}.json"
        if os.path.exists(f):
            for s, g in zip([o, *t], json.load(open(f))):
                got[r["n"], f"{r['site']}-{int(r['zero'])}-{s['x']:.0f}-{s['y']:.0f}"] = ([c["vrot"] for c in s["scans"]], g, r["t0"] - r["zero"])
    d["g"] = [got.get(k) for k in zip(d.set, d.name)]
    d = d[d.g.notna()]
    last = lambda g, T: ([v for t, v in g if t <= T and v] or [np.nan])[-1]  # noqa: E731
    d["later"] = [last(g[1], g[2]) for g in d.g]
    d["most"] = [max([v or 0 for t, v in g[1] if t <= g[2]], default=np.nan) for g in d.g]
    if len(sys.argv) > 5:
        d.drop(columns="g").to_parquet(sys.argv[5])
    if len(sys.argv) > 6:
        sys.exit()
    # Strength of the tornado's swirl in the last scan before the official start (as in step 1).
    at = [([v for t, v in g[1] if t <= g[2] and v] or [np.nan])[-1] for g in d[d.tor].g]
    lim = np.nanmedian(at)
    q = d[~d.tor].copy()
    top = lambda g, a, b: max([v or 0 for t, v in g if a <= t <= b], default=0)  # noqa: E731
    q["event"] = [max((v or 0) for v in g[0]) < lim and top(g[1], 0, 479) < lim <= top(g[1], 480, 780) for g in q.g]
    q["grew"] = [max((v or 0) for v in g[0][-3:]) < lim <= top(g[1], 1, 780) for g in q.g]
    print(f"middle strength of tornado swirls at the start {lim:.1f} m/s; swirls without a tornado {len(q)}, reaching it 8-13 min after zero {q.event.sum()}, at any time up to 13 min {q.grew.sum()}")
    for e, name in (("event", "8 to 13 min after zero (the fake)"), ("grew", "at any time in the 13 min after zero")):
        # One event in a set, drawn at random where there are several; the others of the set never reach it.
        never = np.array([max([v or 0 for v in g[0]] + [v or 0 for _, v in g[1]]) < lim for g in q.g])
        w = q[q[e] | never].assign(k=lambda x: np.random.default_rng(1).random(len(x)))
        w["tor"] = w[e] & (w.k == w.k.where(w[e]).groupby(w.set).transform("max"))
        w = w[w.tor | ~w[e]]
        print("\n" + name)
        for s in SIGNS:
            say(NAME[s], go(w, s, BASE))
    for v in ("vrot", "later", "most"):
        print(f"\n{v}: tornado's swirl {d[d.tor][v].median():.1f}, others {d[~d.tor][v].median():.1f} m/s; missing {d[d.tor][v].isna().mean():.2f} and {d[~d.tor][v].isna().mean():.2f}")
    print("\nall sets, strength at zero, strength just before the start and distance accounted for")
    for s in SIGNS:
        say(NAME[s], go(d, s, [*BASE, "later"], draws=500))
        say(NAME[s] + ", and the largest too", go(d, s, [*BASE, "later", "most"]))
        w = d[d.tor | (d.later >= d.set.map(d[d.tor].set_index("set").later) - 3)]
        say(NAME[s] + ", others just as strong then (3 m/s)", go(w, s, [*BASE, "later"]))
