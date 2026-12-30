"""Tries 3 and 4 (TRY-3-4.md).   RADAR=… python try3_count.py <folder of pack> <out of try2_learn.py> <out of try3_learn.py> <tables of nets.py…>"""
import sys

import numpy as np
import pandas as pd

import try2_count as C

folder, two, three, *OLD = sys.argv[1:]  # OLD: tables of nets.py (day, row, A, W)
m, got = C.load(folder, two)
read = lambda w, s: m[["day", "row"]].merge(pd.concat([pd.read_parquet(f"{three}/{w}-{s}-{f}.parquet") for f in range(5)]), on=["day", "row"], how="left", validate="one_to_one")
more = {w: [read(w, s) for s in (1, 2, 3)] for w in (3, 4)}
z = {"T alone": got[1]} | {n: [q["T"].to_numpy(float) for q in more[w]] for w, n in ((3, "try 3: T, R"), (4, "try 4: T, R, H"))}
assert all(np.isfinite(v).all() for q in z.values() for v in q)
j = m.judge.to_numpy()
big = m[j & (m.y == 1).to_numpy()].groupby("day").who.nunique().nlargest(3).index
for name, k in (("NEAR THE MARKS (this decides)", j), ("without the three biggest days", j & ~m.day.isin(big).to_numpy())):
    print(name)
    times = C.P.drawn(C.parts(m[k], got[1][0][k])[1])
    v = {n: C.lead(m[k], [x[k] for x in q], times) for n, q in z.items()}
    for n, q in z.items():
        print(f"  {n}: {v[n][0]:+.1f}, each seed {[round(C.lead(m[k], [x[k]], times[:, :1])[0], 1) for x in q]}")
    p = pd.concat([pd.read_parquet(f) for f in OLD]).drop_duplicates(["day", "row"])
    p = m[["day", "row"]].merge(p, on=["day", "row"], how="left")
    for n in "AW":
        on = k & p[n].notna().to_numpy()
        print(f"  beside: old network {n} {C.lead(m[on], [p[n].to_numpy(float)[on]], times[:, :1] * 0 + 1)[0]:+.1f} on {on.sum()} of {k.sum()} rows")
    best = max(("T alone", "try 3: T, R"), key=lambda n: v[n][0])
    for a, b in (("try 3: T, R", "T alone"), ("try 4: T, R, H", best)):
        r = np.percentile(v[a][1] - v[b][1], [0.5, 5, 95, 99.5])
        d = v[a][0] - v[b][0]
        print(f"  {a} less {b}: {d:+.1f}, 90% {r[1]:+.1f} to {r[2]:+.1f}, 99% {r[0]:+.1f} to {r[3]:+.1f}:", "STAYS IN" if d >= 2 else "no (2 asked)")
a = pd.read_parquet(f"{folder}/aims.parquet")
print("the aims themselves on left-out rows, rank correlation of said and seen, three seeds together")
for w, c in ((3, ("r1", "r2")), (4, ("r1", "r2", "h"))):
    print(" ", w, {x: round(float(pd.Series(np.mean([q[x] for q in more[w]], 0)).corr(a[x], "spearman")), 2) for x in c})
