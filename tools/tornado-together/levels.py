"""
Version 2's levels: as many marks as version 1 makes at its own (VERSION-2.md, "What frozen and checked asks for", point 2).

  python levels.py <path 1's table> <path 2's table, 232 days> <path 2's table, 188 days> <out folder>

Only marks are counted, on the 420 days that path 2 has read since 2023. No tornado, report or warning is read; nothing is learned.
Writes both lists (one.parquet: version 1 alone, line.parquet: version 2) and levels.json.
"""
import hashlib
import json
import os
import sys

import numpy as np
import pandas as pd

import rows
import join
import version2 as V
import judge as J
import gain

ONE = {"strong": 0.25, "weaker": 0.189}  # version 1's, both-places/levels.json


def main(one, two, more, out):
    used, new = (open(os.path.join(rows.HERE, f)).read().split() for f in ("counted/days.txt", "counted/version-2-days.txt"))
    said = pd.read_parquet(more)
    new = sorted(set(open(os.path.join(rows.HERE, "counted/days-188.txt")).read().split()) & set(new))
    assert len(used) == 232 and len(new) == 188 and set(said.day.astype(str)) <= set(new)
    days = sorted(used + new)
    assert days == rows.allowed(days) and days[0] >= "2023"
    a = rows.load(one, days)
    b = pd.concat([rows.load(two, used), rows.load(more, new)], ignore_index=True)
    q = join.table(a, b, V.Silent(), days)
    with open(os.path.join(rows.HERE, "version-2-line.json")) as f:
        lines = {"one": q[q["from"] == "one"], "line": q.assign(score=V.line(q, json.load(f)["folds"]))}
    os.makedirs(out, exist_ok=True)
    tables, begins = {}, {}
    for k, v in lines.items():
        v = v[V.KEEP].reset_index(drop=True)
        v.to_parquet(f"{out}/{k}.parquet")
        by = {d: x for d, x in v.groupby("day")}
        tables[k], begins[k] = [J.table(by[d]) for d in days if d in by], [gain.prepare.run.begins(d) for d in days if d in by]
    n = lambda k, h: sum(sum(b <= t[0][i] < b + 86400 for i in J.marks(t, h)) for t, b in zip(tables[k], begins[k]))
    res = {}
    for name, h in ONE.items():
        want = n("one", h)
        exact = float(gain.level(tables["line"], begins["line"], want))
        short = next(round(exact, d) for d in range(3, 12) if n("line", round(exact, d)) == n("line", exact))  # the shortest number with the same marks
        res[name] = {"version 1": h, "its marks": int(want), "a day": round(want / len(days), 3), "version 2, exact": exact, "version 2": short, "its marks at it": int(n("line", short))}
        print(name, res[name], flush=True)
    with open(f"{out}/levels.json", "w") as f:
        json.dump(res, f, indent=1)
    for k in lines:
        print(k, len(pd.read_parquet(f"{out}/{k}.parquet")), "rows, SHA-256", hashlib.sha256(open(f"{out}/{k}.parquet", "rb").read()).hexdigest())


if __name__ == "__main__":
    main(*sys.argv[1:])
