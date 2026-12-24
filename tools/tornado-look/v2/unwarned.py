"""
Which right rows of the tables come before any warning, as the common judge counts it: no warning then at the storm's place
and at the places where its tornadoes touch down. Only to learn towards and to look at, never an input.

  python unwarned.py <work> <table folder> <out> <list of days>
"""
import os
import sys
from multiprocessing import Pool

import numpy as np

import report as R
import train as T

J = R.J
FULL = ["_y", "_t", "_up", "_lat", "_lon", "_east", "_north"]


def one(a):
    import shapely

    folder, out, day, tor, war = a
    t = T.Table(folder, day, FULL)
    c = t.c
    up = c["_up"] + R.O.CALC_S
    free, first = np.zeros(len(up), bool), np.full(len(up), np.nan)
    points = J.path(tor)
    q = (up, c["_lat"], c["_lon"], c["_east"], c["_north"])
    y = np.zeros(len(up), bool)
    for i in np.flatnonzero(c["_y"]):
        r = J.right(q, i, points)
        if not r:
            continue
        y[i] = True
        spots = [(q[2][i], q[1][i])] + [(tor[x]["lon"], tor[x]["lat"]) for x in r]
        free[i] = not any(w["t0"] <= up[i] < w["t1"] and any(shapely.contains_xy(w["area"], x, z) for x, z in spots) for w in war)
        first[i] = min(tor[x]["t0"] for x in r) - up[i]
    np.savez_compressed(f"{out}/{day}.npz", y=y, free=free, ahead=first)
    return int(c["_y"].sum()), int(y.sum()), int(free.sum())


if __name__ == "__main__":
    work, folder, out, listed = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    ds = T.days(folder, listed)
    tor, war = R.O.tornadoes(work), J.prepare.warnings(work)
    jobs = []
    for d in ds:
        a = R.O.begins(d)
        near = [q for q in tor if a - 7200 <= q["t0"] < a + 90000]
        on = [w for w in (war.values() if isinstance(war, dict) else war) if w["t0"] < a + 90000 and w["t1"] > a - 3600]
        jobs.append((folder, out, d, near, on))
    with Pool(3) as p:
        r = np.array(p.map(one, jobs, 8))
    print(len(ds), "days; right rows, still right for the judge, of them before a warning:", *r.sum(0))
