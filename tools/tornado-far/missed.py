"""The tornadoes path 1 misses at 2.7 marks a day on its 140 newer days → <work>/missed_rows.json (as its missed.py, from the shared table)."""
import json
import sys

import numpy as np

import base as B
from storms import RADARS

work = sys.argv[1]
d, days = B.storms(work)
tor = B.tornadoes(work, days)
m = B.Marks(d, days, d.second)
found, nr = set(), 0
marks, _ = m.rate(2.7)
q = [d[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north")]
by = {x: g.index.to_numpy() for x, g in d.groupby("day")}
P = {x: [t for t in tor if t["day"] == x] for x in days}
P = {x: (l, B.J.path(l)) for x, l in P.items()}
for i in marks:
    l, pt = P[d.day[i]]
    got = B.J.right(q, i, pt)
    found |= {l[k]["id"] for k in got}
    nr += bool(d.right[i])
out = []
for t in tor:
    k = by.get(t["day"], np.zeros(0, int))
    k = k[(q[0][k] >= t["t0"] - 1800) & (q[0][k] <= t["t0"])]
    one = B.J.path([t])
    k = [i for i in k if B.J.right(q, i, one)]
    out.append({"id": t["id"], "f": t["id"] in found, "storm": len(k) > 0, "near": float(B.O.km(*np.array(list(RADARS.values())).T, t["lat"], t["lon"]).min())})
json.dump(out, open(f"{work}/missed_rows.json", "w"))
print(len(days), "days", len(tor), "tornadoes", len(marks), "marks", nr, "right; found", len(found), "; missed with a storm", sum(r["storm"] and not r["f"] for r in out))
