"""
Which days teach, which are opened once and which stay shut in RADAR-ONLY.md.   python radar_only_days.py <older-days.txt of tornado-tables>

Days run from 12 to 12 UTC. The old days are dealt in blocks of 14 days (as the folds of both paths), so that later learning can keep its distance.
Three blocks that follow each other always go one to `first`, one to `second` and one to `held`, by lot: so each has every season of every year.
"""
import datetime as dt
import os
import sys

import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "radar-only-days")
A, B = dt.date(2015, 1, 1), dt.date(2020, 10, 10)  # HRRR for the height of the melting level is there; 3 days clear of the days that teach
r = np.random.default_rng(20261228)
days = [A + dt.timedelta(i) for i in range((B - A).days + 1)]
blocks = sorted({d.toordinal() // 14 for d in days})
where = {}
for i in range(0, len(blocks), 3):
    for b, k in zip(blocks[i : i + 3], r.permutation(3)):
        where[b] = ("first", "second", "held")[k]
sets = {n: [str(d) for d in days if where[d.toordinal() // 14] == n] for n in ("first", "second", "held")}
sets["held"] = [str(dt.date(2013, 1, 1) + dt.timedelta(i)) for i in range(730)] + sets["held"]
sets["teach"] = sorted(open(sys.argv[1]).read().split())
sets["trial"] = sorted(r.choice(sets["teach"], 32, replace=False).tolist() + r.choice(sets["first"], 8, replace=False).tolist())
for n, x in sets.items():
    open(f"{OUT}/{n}.txt", "w").write("\n".join(x) + "\n")
    print(f"{n:7s} {len(x):5d} days, {x[0]} to {x[-1]}")
