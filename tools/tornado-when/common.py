"""Rows of the kept version, tornadoes, marks. Only the 140 choosing days unless OPEN_COUNT=1 (one count, see ROUNDS.md)."""
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tornado-proof"))
import judge as J  # noqa: E402
import prepare  # noqa: E402

DATA, WORK = os.environ["DATA"], os.environ["WORK"]  # storms/ of tornado-tables; work folder of prepare.py (events, warn)
A_DAY = 2.7


def days(which="chosen"):
    chosen = sorted(open(f"{DATA}/chosen-140.txt").read().split())
    if which == "chosen":
        return chosen
    if os.environ.get("OPEN_COUNT") != "1":
        raise SystemExit("the counting days are shut")
    return sorted(set(open(f"{DATA}/newer-days.txt").read().split()) - set(chosen))


def rows(ds):
    d = pd.read_parquet(f"{DATA}/newer-days.parquet", filters=[("day", "in", ds)])
    d["day"] = d.day.astype(str)
    d["t"] = d.known.astype("int64") / 1000.0
    d["score"], d["id"] = d.second.astype(float), d.storm.astype(str)
    for c in ("lat", "lon", "east", "north"):
        d[c] = d[c].astype(float)
    # The table's place is that of 30 seconds before `known`, as the judge got it before.
    return d.sort_values(["day", "storm", "t"], kind="stable").reset_index(drop=True)


def tornadoes(ds):
    """Per day: the tornadoes near it, as the judge takes them."""
    tor = prepare.tornadoes(WORK)
    out = {}
    for d in ds:
        b = prepare.run.begins(d)
        out[d] = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
    return out


def warnings(ds):
    war = prepare.warnings(WORK)
    out = {}
    for d in ds:
        b = prepare.run.begins(d)
        out[d] = [w for w in war if w["t1"] > b - 7200 and w["t0"] < b + 93600]
    return out


def level_for(count, goal, lo=1e-3, hi=1.0, steps=30):
    """The lowest level with at most `goal` marks in all."""
    for _ in range(steps):
        m = (lo * hi) ** 0.5
        lo, hi = (m, hi) if count(m) > goal else (lo, m)
    return hi


def inside(day, t):
    b = prepare.run.begins(day)
    return b <= t < b + 86400
