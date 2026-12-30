"""
The 707 days of `first` from their three parts, in the order of the days. No outcome is read.   python join_first.py <out folder>
Checks: file sums, content sums of every part, days and rows; writes the four lists, days.csv, by-year.csv and rows.txt.
"""
import hashlib
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
PARTS = {"first-1": "first-half-1.txt", "first-2": "first-half-2-start.txt", "first-end": "first-half-2-end.txt"}
LISTS = ("without", "with", "no-networks", "networks-only")
WHERE = ["day", "t", "lat", "lon", "east", "north", "id"]
content = lambda q: hashlib.sha256(np.round(q[["t", "lat", "lon", "score"]].to_numpy(float), 5).tobytes()).hexdigest()[:16]

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
os.chdir(HERE)
for p in PARTS:
    for l in open(f"{p}/SHA256").read().splitlines():
        h, f = l.split()
        assert hashlib.sha256(open(f"{p}/{f}", "rb").read()).hexdigest() == h, (p, f)
days = {d: p for p, f in PARTS.items() for d in open(f).read().split()}
assert len(days) == 707 == sum(len(open(f).read().split()) for f in PARTS.values())
said, where = {}, None
for n in LISTS:
    q = []
    for p in PARTS:
        d = pd.read_parquet(f"{p}/{n}.parquet")
        assert [n, str(len(d)), "rows", content(d)] in [l.split() for l in open(f"{p}/rows.txt")], (p, n)
        assert set(d.day.map(days)) == {p} and d.notna().all().all() and d.day.is_monotonic_increasing, (p, n)
        q.append(d)
    q = pd.concat(q, ignore_index=True).sort_values("day", kind="stable", ignore_index=True)[[*WHERE, "score"]]
    same = q[["day", "t", "id"]].astype({"id": str})
    where = same if where is None else where
    assert where.equals(same), n  # all four lists have the same rows; "with" and its two parts put their marks at place 31
    q.to_parquet(f"{out}/{n}.parquet", index=False)
    said[n] = len(q), content(q)
open("first-rows.txt", "w").write("".join(f"{n} {a} rows {b}\n" for n, (a, b) in said.items()))
b = pd.concat([pd.read_csv(f"{p}/by-day.csv").assign(part=p) for p in PARTS]).sort_values("day", ignore_index=True)
assert set(b.day) == set(days)
b["rows in the lists"] = b.day.map(where.groupby("day").size()).fillna(0).astype(int)
b.to_csv("first-by-day.csv", index=False)
n = b.drop(columns=["day", "part"])
y = n.groupby(b.day.str[:4]).sum()
y.insert(0, "days", b.groupby(b.day.str[:4]).size())
y.insert(1, "days without a line", (n["rows in the lists"] == 0).groupby(b.day.str[:4]).sum())
y.loc["all"] = y.sum()
y.index.name = "year"
y.to_csv("first-by-year.csv")
open("first-quiet-days.txt", "w").write("".join(d + "\n" for d in b.day[b["rows in the lists"] == 0]))
print(open("first-rows.txt").read(), y.T.to_string())
