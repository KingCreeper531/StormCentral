"""
The places of the open days with their chances, for others to build on:  python share.py <work> <everything.parquet> <warnings> <out folder>

everything: from "EVERYTHING=1 net.py blend". warnings: a folder with Iowa State's zips of tornado warnings (../tornado-proof/prepare.py).
Every place with a blended chance of LOW or more is kept; of the rest one in REST, right ones too, drawn by a fixed number, with its
weight in "stands_for". Closed days never get in, and nothing of a tornado that begins on one. The compare days go into a folder of their own.
"""
import datetime as dt
import os
import sys

import numpy as np
import pandas as pd
import shapely

import learn as L
import places
import train as T
from groups import RADARS, km

sys.path.insert(0, os.path.join(L.HERE, "../tornado-proof"))
import prepare  # noqa: E402

LOW, REST = 0.01, 5


def main(work, everything, warnings, out):
    q = pd.read_parquet(everything)
    q["day"] = q.day.astype(str)
    closed, free, compare = set(open(os.path.join(L.HERE, "closed-days.txt")).read().split()), set(L.days_of("free-days.txt")), set(L.days_of("compare-days.txt"))
    assert not closed & set(q.day) and set(q.day) <= free
    b = q.day.map({d: places.O.begins(d) for d in q.day.unique()})
    q = q[(q.t >= b) & (q.t < b + 86400)]  # nothing past the day's own 24 hours: the next day may be closed
    tor, war = places.O.tornadoes(work), prepare.warnings(os.path.dirname(os.path.abspath(warnings)))
    print(len(q), "places", len(war), "warnings", flush=True)
    r = np.random.default_rng(20261224).random(len(q))
    q = q[(q.score >= LOW) | (r < 1 / REST)].copy()  # right or not: a low place must not give itself away by being there
    q["stands_for"] = np.where(q.score >= LOW, 1, REST).astype(np.int8)
    parts = []
    for d, g in q.groupby("day"):
        g, w0 = g.reset_index(drop=True), places.O.begins(d)
        when, la, lo = (g[c].to_numpy(float) for c in ("t", "lat", "lon"))
        spots, bad = [(la, lo, np.ones(len(g), bool))], np.zeros(len(g), bool)
        i = np.flatnonzero(g.y)
        for x in tor if len(i) else ():
            if abs(x["t0"] - w0 - 43200) < 43200 + 7200:
                hit = np.zeros(len(g), bool)
                hit[i] = places.right([x], when[i], la[i], lo[i], g.east.to_numpy(float)[i], g.north.to_numpy(float)[i])[0]
                bad |= hit & (x["day"] not in free or x["day"] in closed)
                spots.append((np.full(len(g), x["lat"]), np.full(len(g), x["lon"]), hit))
        on = np.zeros((2, len(g)), bool)
        for w in war:
            if w["t0"] < w0 + 86400 and w["t1"] > w0:
                now = (when >= w["t0"]) & (when < w["t1"])
                for k, (y, x, use) in enumerate(spots):
                    j = np.flatnonzero(now & use)
                    if len(j):
                        on[int(k > 0), j] |= shapely.contains_xy(w["area"], x[j], y[j])
        far = np.min([km(la, lo, y, x) for y, x in RADARS], 0) if len(g) else []
        g = g.assign(fold=T.fold(d), radar_km=far, warning_here=on[0], warning_there=on[1])[~bad]
        if bad.any():
            print(d, int(bad.sum()), "rows left out: their tornado begins on a day that isn't open")
        parts.append(g)
    q = pd.concat(parts, ignore_index=True)
    f = lambda c, n: q[c].astype(float).round(n).astype(np.float32)
    odds = q.net.to_numpy(float)
    t = pd.DataFrame({
        "day": q.day, "fold": q.fold.astype(np.int8), "time": q.t.round().astype(np.int64), "track": q.track.astype(np.int32), "row": q.row.astype(np.int32),
        "lat": f("lat", 3), "lon": f("lon", 3), "east": f("east", 1), "north": f("north", 1), "radar_km": f("radar_km", 1),
        "trees": f("trees", 5), "network_odds": odds.round(3).astype(np.float32), "blend": f("score", 5),
        "right": q.y.astype(bool), "minutes_to_it": f("lead", 1), "warning_here": q.warning_here, "warning_there": q.warning_there,
        "stands_for": q.stands_for, "day_weight": q.weight.astype(np.float32),
    }).sort_values(["day", "time", "row"])
    for name, k in (("open-days", ~t.day.isin(compare)), ("compare-days", t.day.isin(compare))):
        for y, g in t[k].groupby(t.day.str[:4]):
            o = os.path.join(out, name, f"places-{y}.parquet")
            os.makedirs(os.path.dirname(o), exist_ok=True)
            g.to_parquet(o, index=False, compression="zstd", compression_level=15)
            print(o, g.day.nunique(), "days", len(g), "rows", int(g.right.sum()), "right", round(os.path.getsize(o) / 1e6, 1), "MB")
    days = pd.Series(sorted(pd.read_json(everything.replace(".parquet", ".days.json"), typ="series", convert_axes=False).index))
    for name, k in (("open-days", ~days.isin(compare)), ("compare-days", days.isin(compare))):
        days[k].to_csv(os.path.join(out, name, "days.txt"), index=False, header=False)


if __name__ == "__main__":
    main(*sys.argv[1:5])
