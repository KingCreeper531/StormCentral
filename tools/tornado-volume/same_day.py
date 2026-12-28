"""
Do depth, mid and column also tell storms of the same day apart? Shown in step 1, decides nothing.

  python same_day.py <newer-days.parquet> <chosen-140.txt> <values folder>

One row of each tornado storm, once for tornadoes still to come (3 to 30 minutes, nearest to 15) and once for those already down (nearest
to the touchdown), against all storms of the same day that never had one, each at its row nearest in time (at most 3 hours away) with a
kept chance within 0.2 in the logit; only those within 10 km of the same distance to the radar where there are any.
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
        q = dict(tuple(d[~d.ever].groupby("day")))
        for kind, on, goal in (("still to come", d.minutes.between(3, 30), 15), ("already down", d.minutes <= 0, 0)):
            c = d[d.right & on]
            c = c.assign(off=(c.minutes - goal).abs()).sort_values(["off", "t"]).drop_duplicates(["day", "storm"])
            rows, near = [], 0
            for n, (_, r) in enumerate(c.iterrows()):
                g = q.get(r.day)
                if g is None:
                    continue
                g = g[(abs(g.z - r.z) <= 0.2) & (abs(g.t - r.t) <= 10800)]
                if (abs(g.km - r.km) <= 10).any():
                    g, near = g[abs(g.km - r.km) <= 10], near + 1
                g = g.assign(away=abs(g.t - r.t)).sort_values("away").drop_duplicates("storm")
                if len(g):
                    rows += [dict(r) | dict(set=n, tornado=True)] + [dict(x) | dict(set=n, tornado=False) for _, x in g.iterrows()]
            print("\n" + ("only the tilts every pattern has" if reading else "all tilts") + f", tornado {kind}: ", end="")
            if not rows:
                print("no pairs")
                continue
            o = pd.DataFrame(rows)
            print(o.set.nunique(), "tornado storms,", near, "of them matched by distance too,", int((~o.tornado).sum()), "quiet partners")
            for k in (*step.THREE, "z", "km"):
                gate.line(k, *gate.won(o[k].astype(float), o))
