"""The two halves of the days: blocks of five days in a row, seed 20261225.  python draw.py"""
import datetime as dt

import numpy as np

days = open("all-days.txt").read().split()
block = np.array([dt.date.fromisoformat(d).toordinal() // 5 for d in days])
names = np.random.default_rng(20261225).permutation(np.unique(block))
first, n = set(), 0
for b in names:
    if n < len(days) / 2:
        first.add(b)
        n += int((block == b).sum())
for f, k in (("days-first.txt", True), ("days-second.txt", False)):
    x = [d for d, b in zip(days, block) if (b in first) == k]
    open(f, "w").write("\n".join(x) + "\n")
    print(f, len(x), "days")
