"""
How many marks at real speed were right, beside the frozen version's and the full-speed replay's. One count that the keeper asked for on 2026-12-29, on one open day.

  python right_live.py <storm events of the year.csv.gz> <real speed.parquet> <replay.parquet> <frozen rows 1.csv> <frozen rows 2.csv> [<day> <from> <to>]

Only the day's own tornadoes are taken out of the year's file (its date, and the next one's up to the end); no other day's line is used.
"""
import csv
import gzip
import json
import os
import sys
import tempfile

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tornado-proof"))
import judge as J  # noqa: E402

events, live, replay, one, two, *h = sys.argv[1:]
day, lo, hi = (h[0], float(h[1]), float(h[2])) if h else ("2023-03-31", 8.0, 14.0)
with open(f"{HERE}/../tornado-together/version-2/open-days.txt") as f:
    if day not in f.read().split():
        raise SystemExit("only an open day")
b = J.prepare.run.begins(day)
dates = {(d.strftime("%Y%m"), str(d.day)) for d in (pd.Timestamp(day), pd.Timestamp(day) + pd.Timedelta(days=1))}
with tempfile.TemporaryDirectory() as folder:
    with gzip.open(events, "rt", newline="", encoding="latin-1") as i, gzip.open(f"{folder}/day.csv.gz", "wt", newline="", encoding="latin-1") as o:
        r = csv.DictReader(i)
        w = csv.DictWriter(o, r.fieldnames)
        w.writeheader()
        w.writerows(x for x in r if (x["BEGIN_YEARMONTH"], x["BEGIN_DAY"]) in dates and x["EVENT_TYPE"] == "Tornado")
    tor = [q for q in J.truth.tornadoes([f"{folder}/day.csv.gz"]) if b <= q["t0"] < b + 86400]
points = J.path(tor)
print(f"{day}, hours {lo:g} to {hi:g}: {sum(b + lo * 3600 <= q['t0'] < b + hi * 3600 for q in tor)} tornadoes began")
V2 = f"{HERE}/../tornado-together/version-2/"


def first(q):  # version 1: path 1's own chance and its own ids
    q = q[q.id.str.startswith("one")]
    return q.assign(score=q.alone, id=q.id.str[4:])


lists = {"at real speed": pd.read_parquet(live), "replay, full speed": pd.read_parquet(replay)}
frozen = [pd.read_csv(f, dtype={"day": str, "id": str}) for f in (one, two)]
for version, cut, old, levels in ((1, first, frozen[0], V2 + "path-1/tornado-ai/both-places/levels.json"), (2, lambda q: q, frozen[1], V2 + "levels.json")):
    with open(levels) as f:
        levels = json.load(f)
    for name, level in levels.items():
        got = {}
        for who, q in {**{k: cut(q) for k, q in lists.items()}, "frozen": old[old.day == day]}.items():
            x = J.table(q[(q.t >= b + lo * 3600) & (q.t < b + hi * 3600)])
            m = J.marks(x, level)
            r = [J.right(x, i, points) for i in m]
            got[who] = [(x[0][i], x[1][i], x[2][i], bool(z)) for i, z in zip(m, r)]
            print(f"version {version}, {name}: {who:18} {len(m):3} marks, {sum(map(bool, r)):3} right, {len({k for z in r for k in z}):3} tornadoes found")
        a, z = got["at real speed"], got["frozen"]
        near = lambda p, l: any(abs(p[0] - k[0]) <= 300 and np.hypot((p[1] - k[1]) * J.KM, (p[2] - k[2]) * J.KM * np.cos(np.radians(p[1]))) <= 10 for k in l)
        for who, x, y in (("only at real speed", a, z), ("only frozen", z, a)):
            alone = [p for p in x if not near(p, y)]
            print(f"   {who}: {len(alone)}, right {sum(p[3] for p in alone)}")
