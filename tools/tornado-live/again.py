"""
What a restart costs: rows of a run that went on against one started cold.  python again.py <went on.rows.parquet> <cold.rows.parquet>
"""
import sys

import numpy as np
import pandas as pd

a, b = (pd.read_parquet(f) for f in sys.argv[1:])
k = ["up", "_lat", "_lon"]
a, b = (q.drop_duplicates(k) for q in (a, b))
t0 = b.up.min()
m = a[a.up >= t0].merge(b, on=k, how="outer", suffixes=("", "_cold"), indicator=True)
print("rows", len(a[a.up >= t0]), "cold", len(b), "in both", int((m._merge == "both").sum()))
m = m[m._merge == "both"]
for lo, hi in ((0, 5), (5, 10), (10, 20), (20, 30), (30, 60)):
    q = m[(m.up - t0 >= lo * 60) & (m.up - t0 < hi * 60)]
    if len(q):
        d = lambda c: 100 * np.isclose(q[c], q[c + "_cold"], atol=1e-3, equal_nan=True).mean()
        print(f"  {lo} to {hi} minutes after the start: {len(q)} rows; the same first chance {d('first'):.1f} of 100, network {d('net'):.1f}, second chance {d('second'):.1f}")
