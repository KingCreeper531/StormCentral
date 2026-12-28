"""python test_joined.py <path 1's table> <path 2's table>     joined.py beside join.py and version2.py on the 232 used days; no outcome is read"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import numpy as np
import pandas as pd

import join
import joined
import rows
import version2 as V

with open(os.path.join(HERE, "../counted/days.txt")) as f:
    days = f.read().split()
with open(os.path.join(HERE, "line.json")) as f:
    folds = json.load(f)["folds"]
one, two = (rows.load(x, days) for x in sys.argv[1:3])
q = join.table(one, two, V.Silent(), days)
q["score"] = V.line(q, folds)
r = pd.concat([joined.join(one[one.day == d].reset_index(drop=True), two[two.day == d].reset_index(drop=True), d, folds) for d in days], ignore_index=True)
assert len(q) == len(r) and (q.id == r.id).all() and (q.day == r.day).all()
print(len(r), "rows, farthest apart", max(float(np.abs(q[c] - r[c]).max()) for c in ("t", "lat", "lon", "east", "north", "score")))
