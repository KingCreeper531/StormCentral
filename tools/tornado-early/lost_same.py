#!/usr/bin/env python3
"""
At as many marks as there were tornado warnings: which tornadoes had one before touchdown (WHERE-LOST.md). It explains, it decides nothing.

  python lost_same.py <work> <list of days> <blend scores> <lost-low.parquet> <number of warnings>
"""
import sys

import pandas as pd

import lost_low as X

work, listed, scores, low, goal = sys.argv[1:6]
days = sorted(open(listed).read().split())
q = pd.read_parquet(scores)
q = q.assign(day=q.day.astype(str))
q, tor, m = q[q.day.isin(days)], X.O.tornadoes(work), pd.read_parquet(low)
lo, hi = 0.08, 0.3
for _ in range(12):
    k = (lo + hi) / 2
    lo, hi = (k, hi) if X.count(q, k, tor, days)[0] > int(goal) else (lo, k)
n, r, first = X.count(q, hi, tor, days)
t = m.id.map(first)
ours, warned, strong = t < m.t0, m.lead.notna(), m.ef >= 2
print(f"level {hi:.3f}: {n} marks, {r} right; before touchdown {ours.sum()}, 10 minutes or more {((m.t0 - t) >= 600).sum()}, EF2+ {(ours & strong).sum()} of {strong.sum()}")
print(f"warnings: before touchdown {warned.sum()}, 10 minutes or more {(m.lead >= 10).sum()}, EF2+ {(warned & strong).sum()}")
print(f"both {(ours & warned).sum()}, only warned {(~ours & warned).sum()}, only here {(ours & ~warned).sum()}")
case = (m.kind == "E scored low") & (m.lead >= 5)
print(f"of the {case.sum()} scored low and warned 5 minutes or more before: {(ours & case).sum()} before touchdown")
