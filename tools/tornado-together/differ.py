"""
How different are the two paths?  python differ.py <work> <path 1's table> <path 2's table> <days…or file> [marks a day…]

At the same number of marks a day for both: which tornadoes each finds that the other misses; how many wrong marks they share (within
10 km of each other while both hold); and what the plain union of both lists gives, against each path alone at the same number of marks.
"""
import math
import os
import sys

import numpy as np
import pandas as pd

import rows
import count as C
import judge as J


def threshold(c, w, goal):
    m = c.n[0] @ w / w.sum()
    return c.grid[int(np.argmin(abs(m - goal)))]


def begun(q, h, tor, day):
    """The marks at a level: time, place, motion and the tornadoes they are right about."""
    x, p = J.table(q), J.path(tor)
    b = J.prepare.run.begins(day)
    return [(x[0][i], *(x[k][i] for k in range(1, 5)), {j for j in J.right(x, i, p)}) for i in J.marks(x, h) if b <= x[0][i] < b + 86400]


def together(a, b):
    """Do two marks cover the same storm? Within 10 km at the later one's beginning, the earlier one moved on, while both hold."""
    if a[0] > b[0]:
        a, b = b, a
    d = b[0] - a[0]
    if d > J.HOLDS:
        return False
    y = (b[1] - a[1]) * J.KM - a[4] * d / 1000
    x = (b[2] - a[2]) * J.KM * math.cos(math.radians(b[1])) - a[3] * d / 1000
    return x * x + y * y <= J.NEAR_KM**2


def main(work, one, two, days, goals):
    truth = C.Truth(work)
    w = rows.day_weights(days, work)
    W = np.array([w[d] for d in days])
    q = {"path 1": one, "path 2": two}
    res = {k: C.Counted(truth, days, v) for k, v in q.items()}
    by = {k: dict(tuple(v.groupby("day"))) for k, v in q.items()}
    names = list(q)
    for g in goals:
        h = {k: threshold(res[k], W, g) for k in q}
        t = np.zeros((2, 4))  # all and EF2+: both, only 1, only 2, neither
        wrong = np.zeros((2, 2))  # path × all wrong, shared
        right = np.zeros((2, 2))
        for d, u in zip(days, W):
            tor = truth.near(d)[0]
            m = {k: begun(by[k].get(d, v[:0]), h[k], tor, d) for k, v in q.items()}
            got = [set().union(*(x[5] for x in m[k])) for k in names]
            for j, x in enumerate(tor):
                if x["day"] == d:
                    i = 0 if j in got[0] and j in got[1] else 1 if j in got[0] else 2 if j in got[1] else 3
                    t[0, i] += 1
                    t[1, i] += x["ef"] >= 2
            for n, k in enumerate(names):
                for x in m[k]:
                    same = any(together(x, y) for y in m[names[1 - n]])
                    (right if x[5] else wrong)[n] += 1, same
        print(f"\nAbout {g} marks a day each ({len(days)} days, {int(t[0].sum())} tornadoes, counted once each, no weights)")
        for n, k in enumerate(("all tornadoes", "EF2 and stronger")):
            s = t[n]
            print(f"  {k}: both {int(s[0])}, only path 1 {int(s[1])}, only path 2 {int(s[2])}, neither {int(s[3])}")
        for n, k in enumerate(names):
            print(f"  {k}: {int(right[n, 0])} right marks, the other marks the same storm at {int(right[n, 1])}; {int(wrong[n, 0])} wrong, shared {int(wrong[n, 1])}")
        # The plain union: whatever is above its own level in either.
        both = pd.concat([v.assign(score=(v.score / h[k])) for k, v in q.items()], ignore_index=True)
        union = C.Counted(truth, days, both)
        k = int(np.argmin(abs(union.grid - 1)))
        n = (union.n[:, k] * W).sum(1) / W.sum()
        same = C.compare({**res, "union": union}, w, (round(float(n[0]), 2),), "path 2")
        print(C.shown(same))


if __name__ == "__main__":
    work, a, b, listed, *goals = sys.argv[1:]
    want = open(listed).read().split()
    # AS_LISTED=1: path 1's places as in look 1, to repeat exactly that comparison
    a, b = rows.load(a, want, at_tornado=not os.environ.get("AS_LISTED")), rows.load(b, want)
    days = sorted(set(a.day) & set(b.day)) if os.environ.get("BOTH") else rows.allowed(want)
    main(work, a, b, days, [float(g) for g in goals] or [1, 2.7, 5])
