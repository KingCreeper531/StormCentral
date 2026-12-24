"""
What the low scans say about each row of path 1's table:  python join.py <work> <days.txt> <folder of looks> <out.parquet>

f_: the nearest weather radar that had a scan in the last 12 minutes; s_: the next one; t_: the third; a_: the nearest airport radar.
Of each the newest look (sweep.NAMES), its age in minutes, its km, and of the last half hour the highest and mean rotation speed, the
highest turning, and how many scans. Only looks that the row could know: low.py gives the first such row for each.
"""
import os
import sys

import numpy as np
import pandas as pd

import base as B
import sweep

KINDS = {"f": ("w", 0), "s": ("w", 1), "t": ("w", 2), "a": ("a", 0)}
MORE = ("age", "km", "max30", "mean30", "turn30", "count")


def day(g, x):
    """g: the day's rows of the table; x: the day's looks → columns for g's rows."""
    out = {f"{k}_{n}": np.full(len(g), np.nan, np.float32) for k in KINDS for n in (*sweep.NAMES, *MORE)}
    t = g.t.to_numpy(float) - 40
    at = pd.Series(np.arange(len(g)), g.index)
    x = x.assign(i=at.loc[x.row].to_numpy(), ready=t[at.loc[x.row].to_numpy()])
    # A place outside the beam's reach has no velocity at all: not a look.
    x = x[x.seen > 0]
    rows = g.assign(i=np.arange(len(g))).groupby("storm").i
    looks = {s: y for s, y in x.groupby("storm")}
    v = [sweep.NAMES.index(n) for n in ("vrot", "shear")]
    for s, i in rows:
        if s not in looks:
            continue
        y = looks[s].sort_values("start")
        ready, start, km = (y[c].to_numpy(float) for c in ("ready", "start", "km"))
        val, name, kind = y[list(sweep.NAMES)].to_numpy(), (y.kind + y.site).to_numpy(), y.kind.to_numpy()
        for r in i.to_numpy():
            ok = (ready <= t[r]) & (start >= t[r] - 1800)
            fresh = ok & (start >= t[r] - 720)
            for want in ("w", "a"):
                have = {}
                for k in np.flatnonzero(fresh & (kind == want)):
                    have[name[k]] = k  # the newest of each radar
                order = sorted(have.values(), key=lambda k: km[k])
                for p, (w, rank) in KINDS.items():
                    if w != want or rank >= len(order):
                        continue
                    k = order[rank]
                    for n, z in zip(sweep.NAMES, val[k]):
                        out[f"{p}_{n}"][r] = z
                    h = val[ok & (name == name[k])]
                    out[f"{p}_age"][r], out[f"{p}_km"][r], out[f"{p}_count"][r] = (t[r] + 40 - start[k]) / 60, km[k], len(h)
                    if np.isfinite(h[:, v[0]]).any():
                        out[f"{p}_max30"][r], out[f"{p}_mean30"][r], out[f"{p}_turn30"][r] = np.nanmax(h[:, v[0]]), np.nanmean(h[:, v[0]]), np.nanmax(h[:, v[1]])
    return pd.DataFrame(out, index=g.index)


def one(a):
    return day(*a)


if __name__ == "__main__":
    from multiprocessing import Pool

    work, listed, folder, o = sys.argv[1:]
    d, days = B.storms(work)
    ds = [x for x in B.words(listed) if x in days]
    have = [x for x in ds if os.path.exists(f"{folder}/{x}.parquet")]
    by = dict(tuple(d.groupby("day")))
    lost = [x for x in ds if x not in have and x in by and (by[x]["first"] >= 0.01).any()]
    if lost:
        raise SystemExit(f"no looks yet for {lost}")
    with Pool(4) as p:
        got = p.map(one, [(by[x], pd.read_parquet(f"{folder}/{x}.parquet")) for x in have], chunksize=1)
    pd.concat(got).to_parquet(o, compression="zstd")
    print(len(have), "days", sum(map(len, got)), "rows")
