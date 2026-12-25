"""Explains the rehearsal, decides nothing: where along idea 6's chance does A know more? The gate's own scores and rows, 140 days.  python why.py <gate folder>"""
import sys

import numpy as np
import pandas as pd

import base as B
import gate as G

folder = sys.argv[1]
a = pd.read_parquet(f"{folder}/scores.parquet")
key = ["day", "storm", "t"]
a = a.merge(pd.read_parquet(f"{folder}/moments.parquet")[[*key, "y", "who", "ahead", "had", "base", "vrot_place"]], on=key, validate="one_to_one")
s = pd.read_parquet(f"{B.DATA}/newer-days-both.parquet", columns=["day", "storm", "known", "second6"], filters=[("day", "in", sorted(a.day.unique()))])
s = s.assign(day=s.day.astype(str), t=s.known.astype("int64") / 1000.0).drop_duplicates(key)[[*key, "second6"]]
a = a.merge(s, on=key, how="left", validate="one_to_one")
a = a[(a.y != -1) & (a.second6 > 0)]
p = a.second6.astype(float)
a = a.assign(base=np.log(p / (1 - p)))
for lo, hi in ((0, 1), (0, 0.05), (0.05, 0.15), (0.15, 0.3), (0.3, 1)):
    q = a[(p >= lo) & (p < hi)].reset_index(drop=True)
    one, many = G.number(q, q.A)
    v = np.percentile(many[np.isfinite(many)], [0.5, 5, 95, 99.5])
    print(f"idea 6 {lo} to {hi}: {(q.y == 1).sum()} yes ({q[q.y == 1].who.nunique()} tornadoes, {q[q.y == 1].day.nunique()} days), {(q.y == 0).sum()} no; A {one:.1f}  90% {v[1]:.1f} to {v[2]:.1f}  99% {v[0]:.1f} to {v[3]:.1f}")
