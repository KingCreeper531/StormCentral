"""
The joined list for version 2 (tornado-proof/VERSION-2.md): the simple line, learned once on the 232 days of counted/days.txt.

  python version2.py learn <work> <path 1's table> <path 2's table> <line.json>     five lines, one for each fold
  python version2.py say <line.json> <days> <path 1's table> <path 2's table> <out folder>     one.parquet and line.parquet for gain.py

`say` needs no truth and reads none: only what both paths said. Each day gets the line of its own fold, which has learned from no day
of that fold and from none within 3 days of one.
"""
import json
import os
import sys

import numpy as np
import pandas as pd

import rows
import join

NAMES = ["one", "two"]
KEEP = ["day", "t", "lat", "lon", "east", "north", "id", "score"]


class Silent:
    """In the place of the truth: join.table asks for the tornadoes near a day, and gets none."""

    def near(self, day):
        return [], []


def learn(work, one, two, out):
    import count as C

    want = open(os.path.join(rows.HERE, "counted/days.txt")).read().split()
    days = rows.allowed(want)
    assert days == sorted(want)
    q = join.table(rows.load(one, want), rows.load(two, want), C.Truth(work), days)
    w = rows.day_weights(days, work)
    u, x, y, lines = q.day.map(w).to_numpy(float), join.columns(q, NAMES), q.y.to_numpy(bool), []
    for f in range(5):
        k = q.day.map({d: rows.apart(d, f) for d in days}).to_numpy(bool)
        m = join.Line(x[k], y[k], u[k])
        lines.append({"mean": m.m.tolist(), "sd": m.s.tolist(), "weights": m.lr.coef_[0].tolist(), "constant": float(m.lr.intercept_[0]), "days": int(q.day[k].nunique())})
    json.dump({"inputs": ["log odds of path 1", "path 1 says something", "log odds of path 2", "path 2 says something"], "folds": lines}, open(out, "w"), indent=1)


def line(q, lines):
    x, f, p = join.columns(q, NAMES), q.day.map({d: rows.fold(d) for d in q.day.unique()}).to_numpy(), np.zeros(len(q))
    for k, m in enumerate(lines):
        z = ((x[f == k] - m["mean"]) / m["sd"]) @ np.array(m["weights"]) + m["constant"]
        p[f == k] = 1 / (1 + np.exp(-z))
    return p


def say(lines, listed, one, two, out):
    want = open(listed).read().split()
    days = rows.allowed(want)
    assert days == sorted(want), "a day that may not be opened"
    one, two = rows.load(one, want), rows.load(two, want)
    assert set(one.day) | set(two.day) <= set(want)
    q = join.table(one, two, Silent(), days).drop(columns="y")
    os.makedirs(out, exist_ok=True)
    q.loc[q["from"] == "one", KEEP].to_parquet(f"{out}/one.parquet")
    q.assign(score=line(q, json.load(open(lines))["folds"]))[KEEP].to_parquet(f"{out}/line.parquet")
    print(len(days), "days;", len(one), "rows of path 1 on", one.day.nunique(), "days,", len(two), "of path 2 on", two.day.nunique())


if __name__ == "__main__":
    {"learn": learn, "say": say}[sys.argv[1]](*sys.argv[2:])
