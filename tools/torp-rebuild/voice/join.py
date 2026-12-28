"""Joins the four parts of the reading for the third voice into one file and checks it. Knows and shows no outcome.
  python join.py <places.parquet> <parts.json> <out.parquet> <chances-0> <chances-1> <chances-2> <chances-3>"""
import hashlib
import json
import sys

import numpy as np
import pandas as pd

from voice import FAR, NEAR, OLD, READY, at_radar

places, parts, out, *files = sys.argv[1:]
d = at_radar(pd.read_parquet(places))
lists = json.load(open(parts))
assert len(files) == len(lists) == 4
own = []
for n, f in enumerate(files):
    c = pd.read_parquet(f)
    want = d[d.radar.isin(lists[n])]
    assert c.row.is_unique and set(c.row) == set(want.row), f"part {n}: other places than its own"
    print("part", n, len(c), "places; looked", int(c.looked.sum()), "| empty", int((~c.looked).sum()))
    own.append(c)
a = pd.concat(own, ignore_index=True)
assert len(a) == len(d) and a.row.is_unique and set(a.row) == set(d.row), "places missing or twice"
a = a.set_index("row").loc[d.row].reset_index()
assert (a.radar.to_numpy() == d.radar.to_numpy()).all() and np.allclose(a.far, d.far)
assert (a.looked == a.chance.notna()).all() and a.chance.dropna().between(0, 1).all()
assert set(a.why) == {"", "no scan", "beyond 160 km"} and ((a.why == "") == a.looked).all()
assert ((a.why == "beyond 160 km") == (a.far > FAR)).all()
assert a.age.dropna().between(READY, OLD).all() and (a.away.dropna() <= NEAR).all()
assert (a.chance[a.away.isna() & a.looked] == 0).all()
a.to_parquet(out, index=False)
print(len(a), "places, each once |", a.why.replace("", "looked").value_counts().to_dict(), "| object within 10 km", int(a.away.notna().sum()), "| scan but no object", int((a.looked & a.away.isna()).sum()))
print("age of the scan, middle", round(float(a.age.median())), "s | SHA-256", hashlib.sha256(open(out, "rb").read()).hexdigest())
