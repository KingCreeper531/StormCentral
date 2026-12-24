"""
Chooses the level on the open days, as RULES.md says: the highest whole number of m/s at which at most 1 in 40 of the
tornadoes found by ProbTor at 30% is lost.

  python level.py <judge work folder> <level-days.txt> <scans folder> <out.json> [low|all] [probtor_listed|tvs]

Marks, right marks and found tornadoes are counted by the common judge's own functions (../tornado-proof/judge.py).
"""
import json
import sys

import numpy as np
import pandas as pd

import check
import judge
import prepare


def count(days, tor, by):
    """Marks, right ones, and for each tornado found the time of its first right mark."""
    n, good, found = 0, 0, {}
    for d in days:
        b = prepare.run.begins(d)
        near = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
        pts, q = judge.path(near), judge.table(by[d])
        for i in judge.marks(q, STRONG):
            r = judge.right(q, i, pts)
            if b <= q[0][i] < b + 86400:
                n, good = n + 1, good + bool(r)
            for x in r:
                if near[x]["day"] == d:
                    k = near[x]["id"]
                    found[k] = min(found.get(k, np.inf), q[0][i])
    return n, good, found


if __name__ == "__main__":
    work, listed, scans, out = sys.argv[1:5]
    heights, source = (sys.argv[5:] + ["low", "probtor_listed"][len(sys.argv) - 5 :])[:2]
    STRONG = 30 if source == "probtor_listed" else 1
    days, tor = open(listed).read().split(), prepare.tornadoes(work)
    rows = {}
    for d in days:
        v = check.values(work, d, scans, heights)
        rows[d] = v[(v.source == source) & (v.score >= STRONG)]
    n0, g0, f0 = count(days, tor, rows)
    print(f"{source}, {heights}: {len(days)} days, {n0} marks, {g0} right, {len(f0)} tornadoes found; rows without a scan {100 * np.mean(pd.concat(rows.values()).rotation.isna()):.1f}%")
    table, best = [], 0
    for level in range(3, 26):
        n, g, f = count(days, tor, {d: v[v.rotation.isna() | (v.rotation >= level)] for d, v in rows.items()})
        lost = [k for k in f0 if k not in f]
        late = [(f[k] - f0[k]) / 60 for k in f0 if k in f]
        row = dict(level=level, marks=n, right=g, wrong_less=round(100 * (1 - (n - g) / max(n0 - g0, 1)), 1), lost=len(lost), lost_of_100=round(100 * len(lost) / max(len(f0), 1), 1), minutes_later=round(float(np.mean(late)), 1), later_than_5=int(np.sum(np.array(late) > 5)))
        table.append(row)
        print(row)
        if len(lost) <= len(f0) / 40:
            best = level
    pick = next((r for r in table if r["level"] == best), None)
    go = bool(pick and pick["wrong_less"] >= 25)
    json.dump(dict(source=source, heights=heights, level=best, open_the_compare_days=go, before=dict(marks=n0, right=g0, found=len(f0)), table=table), open(out, "w"), indent=1)
    print("level", best, "| at least a quarter fewer wrong marks:", go)
