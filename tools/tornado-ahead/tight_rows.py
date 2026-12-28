"""
The rows of the tightness gate (TIGHT.md): marks of path 1's first chance at 2.7 a day on the open days of 2020 to 2022, and their scans. No outcome is read.

  python tight_rows.py <folder>     → moments.parquet, jobs.json (for read.py and tight_scans.py)
"""
import os
import sys

import numpy as np
import pandas as pd

import base as B
import pick

RATE = 2.7


def marks(days):
    d = B.table("older-days.parquet", days, ["probtor10"])
    d = d.assign(id=d.storm.astype(str), score=d["first"].astype(float))
    q = {k: g.sort_values(["t", "score", "id"], ascending=[True, False, True], kind="stable") for k, g in d.groupby("day")}
    Q = {k: B.J.table(g) for k, g in q.items()}
    inside = lambda k, t: (b := B.prepare.run.begins(k)) <= t < b + 86400
    begun = lambda h: [(k, i) for k, x in Q.items() for i in B.J.marks(x, h) if inside(k, x[0][i])]
    v = np.unique(d.score[d.score > 0.05])
    lo, hi = 0, len(v) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        lo, hi = (m, hi) if len(begun(v[m])) > RATE * len(days) else (lo, m)
    return pd.DataFrame([q[k].iloc[i] for k, i in begun(v[hi])]).drop(columns=["id", "score"]).reset_index(drop=True), v[hi]


if __name__ == "__main__":
    folder = sys.argv[1]
    days = sorted(open(f"{B.DATA}/older-days.txt").read().split())
    shut = set(open(f"{B.PATH1}/tools/tornado-ai/closed-days.txt").read().split()) | set(open(f"{B.HERE}/../tornado-proof/compare-days.txt").read().split())
    assert not shut & set(days) and max(days) < "2023"
    m, h = marks(days)
    print(f"{len(days)} days, level {h:.4f}, {len(m)} marks on {m.day.nunique()} days")
    for c in ("storm",):
        m[c] = m[c].astype(int)
    for c in ("first", "probtor10", "t", "lat", "lon", "east", "north", "km_radar"):
        m[c] = m[c].astype(float)
    os.makedirs(folder, exist_ok=True)
    m, jobs = pick.scans(m, folder)
    print("with a scan", int((m.scan0 >= 0).sum()), ", with three", int((m.scan2 >= 0).sum()), ";", len(jobs), "scans")
