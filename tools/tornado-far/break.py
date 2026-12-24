"""
Attempts to break ideas 1 and 4 on the gate's days:  python break.py <work> <days.txt> <folder of low.py> <joined.parquet> <tmp folder>

  volumes   only the scans that begin a volume, none of the extra ones people switch on
  later     every scan known 3 minutes later
  swapped   each storm gets the values of another storm of the same radar and hour (what is left is weather, not the storm)
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import base as B
import gate as G
import join
import together as M


def firsts(x):
    import radar
    from count import UTC, dt

    ok = np.zeros(len(x), bool)
    air = (x.kind == "a").to_numpy()
    for s, g in x[~air].groupby("site"):
        v = []
        for d in {dt.datetime.fromtimestamp(t, UTC).date() for t in (g.start.min(), g.start.max())}:
            v += list(radar.volumes("K" + s, d))
        v = np.array(sorted(v) or [0.0])
        t = g.start.to_numpy(float)
        ok[x.index.get_indexer(g.index)] = abs(v[:, None] - t).min(0) <= 30
    return ok | air


def one(a):
    g, f, how = a
    x = pd.read_parquet(f)
    if how == "volumes":
        x = x[firsts(x)]
    if how == "later":
        # The first row of the storm that is 3 minutes or more after the one that could know it.
        t = g.t
        new = {}
        for s, i in g.groupby("storm").groups.items():
            i = np.array(i)
            tt = t.loc[i].to_numpy(float)
            k = np.searchsorted(tt, tt + 180)
            new |= {a: (i[b] if b < len(i) else -1) for a, b in zip(i, k)}
        x = x.assign(row=[new.get(r, -1) for r in x.row])
        x = x[x.row >= 0]
    return join.day(g, x)


def swapped(d, x):
    """Rows of one day, hour and distance (steps of 40 km) in another order, whole storms at a time where possible."""
    r = np.random.default_rng(5)
    cols = [c for c in x if c[:2] in ("f_", "s_", "t_", "a_")]
    key = d.day + "/" + (d.t // 3600).astype(int).astype(str) + "/" + (x.f_km // 40).fillna(-1).astype(int).astype(str)
    out = x.copy()
    for _, i in key.groupby(key).groups.items():
        storms = d.storm.loc[i].to_numpy()
        u = np.unique(storms)
        to = dict(zip(u, np.roll(r.permutation(u), 1))) if len(u) > 1 else {u[0]: u[0]}
        rows = {s: np.array(i)[storms == s] for s in u}
        for s in u:
            b = rows[to[s]]
            out.loc[rows[s], cols] = x.loc[b[np.arange(len(rows[s])) % len(b)], cols].to_numpy()
    return out


if __name__ == "__main__":
    work, listed, folder, joined, tmp = sys.argv[1:]
    d, _ = B.storms(work)
    have = [x for x in B.words(listed) if os.path.exists(f"{folder}/{x}.parquet")]
    by = dict(tuple(d.groupby("day")))
    files = {"as it is": joined}
    for how in ("volumes", "later"):
        files[how] = f"{tmp}/{how}.parquet"
        if not os.path.exists(files[how]):
            with Pool(2) as p:
                pd.concat(p.map(one, [(by[x], f"{folder}/{x}.parquet", how) for x in have], chunksize=1)).to_parquet(files[how])
    z = pd.read_parquet(joined)
    files["swapped"] = f"{tmp}/swapped.parquet"
    if not os.path.exists(files["swapped"]):
        swapped(d.loc[z.index], z).to_parquet(files["swapped"])
    d0, days, x0 = M.table(work, listed, joined)
    p0, see = M.chance(d0, x0, ["second"]), x0.f_vrot.notna().to_numpy()
    y, day = d0.right.to_numpy(), d0.day.to_numpy()
    begun = y & (d0.minutes.to_numpy() <= 0)
    for how, f in files.items():
        _, _, x = M.table(work, listed, f)
        for name, cols in (("idea 1", M.ONE), ("idea 4", M.ONE + M.ALL)):
            q = M.chance(d0, x, cols)
            print(f"{how}, {name}: over path 1 {G.gain(p0[see], q[see], y[see], day[see], days)}; not begun {G.gain(p0[see & ~begun], q[see & ~begun], y[see & ~begun], day[see & ~begun], days)}", flush=True)
