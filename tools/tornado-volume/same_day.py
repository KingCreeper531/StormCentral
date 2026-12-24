"""
Do depth, mid and column also tell storms of the same day apart? Shown in step 1, decides nothing.

  python same_day.py <newer-days.parquet> <chosen-140.txt> <values folder>

As in the gate: a storm's row nearest to 15 minutes before its tornado (3 to 30) against all storms of the same day that never had one,
each at its row nearest in time (at most 3 hours away) with a kept chance within 0.2 in the logit.
"""
import sys
import warnings

import numpy as np
import pandas as pd

import gate
import sets
import step

warnings.filterwarnings("ignore")
if __name__ == "__main__":
    src, listed, values = sys.argv[1:]
    d = sets.table(src, set(open(listed).read().split()))
    d = d[d["second"] >= 0.03].reset_index(drop=True)
    d["known"] = d.t
    for reading in (False, True):
        d[step.THREE] = step.join(d, values, reading)
        c = d[d.right & d.minutes.between(3, 30)]
        c = c.assign(off=(c.minutes - 15).abs()).sort_values(["off", "t"]).drop_duplicates(["day", "storm"])
        q, rows = dict(tuple(d[~d.ever].groupby("day"))), []
        for n, (_, r) in enumerate(c.iterrows()):
            g = q.get(r.day)
            if g is None:
                continue
            g = g[(abs(g.z - r.z) <= 0.2) & (abs(g.t - r.t) <= 10800)]
            g = g.assign(away=abs(g.t - r.t)).sort_values("away").drop_duplicates("storm")
            if len(g):
                rows += [dict(r) | dict(set=n, tornado=True)] + [dict(x) | dict(set=n, tornado=False) for _, x in g.iterrows()]
        o = pd.DataFrame(rows)
        print("\nonly the tilts every pattern has" if reading else "all tilts", "-", o.set.nunique(), "tornado storms with", int((~o.tornado).sum()), "quiet partners of the same day")
        for k in (*step.THREE, "z", "km"):
            gate.line(k, *gate.won(o[k].astype(float), o))
