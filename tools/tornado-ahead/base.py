"""Paths and what every step shares. PATH1: a checkout of tornado-ai-2 (its reader). DATA: storms/ of tornado-tables. WORK: events/ of prepare.py."""
import datetime as dt
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
DATA, WORK, PATH1 = (os.environ[k] for k in ("DATA", "WORK", "PATH1"))
sys.path.insert(0, os.path.join(HERE, "..", "tornado-proof"))
import judge as J  # noqa: E402
import prepare  # noqa: E402

fold = lambda day: dt.date.fromisoformat(day).toordinal() // 14 % 5
apart = lambda day, f: all(fold(str(dt.date.fromisoformat(day) + dt.timedelta(days=k))) != f for k in range(-3, 4))
AHEAD_S = 180


def table(name, days, columns):
    """Rows of a table at at_tornado's place, sorted by day, storm and time."""
    d = pd.read_parquet(f"{DATA}/{name}", columns=["day", "storm", "known", "lat", "lon", "east", "north", "km_radar", "first", *columns], filters=[("day", "in", days)])
    d["day"] = d.day.astype(str)
    d["t"] = d.known.astype("int64") / 1000.0
    for c in ("lat", "lon", "east", "north"):
        d[c] = d[c].astype(float)
    return J.at_tornado(d).sort_values(["day", "storm", "t"], kind="stable").reset_index(drop=True)


def label(a):
    """Per row: 1 a mark begun now is right about a tornado still 3 to 30 minutes away; -1 about one down, over or nearer; 0 nothing. And its number."""
    g, tor = a
    q, p = tuple(g[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north")), J.path(tor)
    y, who, ahead = np.zeros(len(g), int), np.full(len(g), "", object), np.full(len(g), np.nan)
    for i in range(len(g)):
        r = [tor[k] for k in J.right(q, i, p)]
        if r:
            x = min(r, key=lambda z: z["t0"])
            y[i], who[i], ahead[i] = 1 if x["t0"] >= q[0][i] + AHEAD_S else -1, x["id"], (x["t0"] - q[0][i]) / 60
    return g.assign(y=y, who=who, ahead=ahead)


def labelled(d, processes=4):
    from multiprocessing import Pool

    tor = prepare.tornadoes(WORK)
    begin = {k: prepare.run.begins(k) for k in d.day.unique()}
    todo = [(g, [q for q in tor if q["t1"] > begin[k] - 7200 and q["t0"] < begin[k] + 93600]) for k, g in d.groupby("day")]
    with Pool(processes) as p:
        d = pd.concat(p.map(label, todo, chunksize=8), ignore_index=True)
    b = d.day.map(begin)
    return d[(d.t >= b) & (d.t < b + 86400)].reset_index(drop=True)  # each moment belongs to one day
