"""
Step 1b. NOAA's surroundings (ProbSevere) at each moment that could be half of a pair: one file every 10 minutes.

  python surroundings.py <moments.parquet> <out folder> [processes]

Only moments within two hours of a tornado storm's moment are kept, only of chains seen at least twice by then, and one per
chain and 10 minutes. The outline is the nearest within 5 km. Its number goes along, so that two cells of one outline never
become a pair.
"""
import datetime as dt
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd
import shapely

import fetch
import probsevere as P

NEAR_KM = 5


def join(m, rows, rings):
    """For moments m of one file: the row of the nearest outline."""
    a = np.array(rows, float).reshape(-1, len(fetch.NAMES))
    polys = []
    for r in rings:
        q = np.asarray(r, float).reshape(-1, 2) / 100
        polys.append(q)
    got = []
    for la, lo in zip(m.lat, m.lon):
        c = np.cos(np.radians(la))
        best, far = -1, NEAR_KM
        for i, q in enumerate(polys):
            if q[:, 1].min() - 0.05 > la or q[:, 1].max() + 0.05 < la or q[:, 0].min() - 0.07 > lo or q[:, 0].max() + 0.07 < lo:
                continue
            d = shapely.Polygon(np.c_[(q[:, 0] - lo) * 111.195 * c, (q[:, 1] - la) * 111.195]).distance(shapely.Point(0, 0))
            if d < far or (d == far == 0 and best < 0):
                best, far = i, d
        got.append(np.r_[a[best], far] if best >= 0 else np.full(len(fetch.NAMES) + 1, np.nan))
    x = pd.DataFrame(np.array(got).reshape(-1, len(fetch.NAMES) + 1), columns=["ps_" + n for n in fetch.NAMES] + ["ps_km"], index=m.index)
    x["ps_outlines"] = len(polys)
    return x


def one(a):
    k, t, up, m = a
    try:
        _, _, rows, rings, v3 = fetch.one((k, t, up))
    except Exception:
        return None
    if v3 not in (True, False) or not rows:
        return None
    x = join(m, rows, rings)
    x["ps_v3"], x["ps_t"] = v3, t
    return m.join(x)


def day(a):
    d, m, out = a
    o = f"{out}/{d}.parquet"
    if os.path.exists(o):
        return d, -1
    fs = []
    for k in (0, 1):
        fs += P.files(dt.date.fromisoformat(d) + dt.timedelta(k))
    fs.sort()
    ft = np.array([f[0] for f in fs])
    if not len(ft):
        return d, 0
    m = m.copy()
    # The newest file at the moment's time rounded up to 10 minutes, never more than 10 minutes old or 8 minutes ahead.
    slot = np.ceil(m.t / 600) * 600
    m["file"] = np.searchsorted(ft, slot, side="right") - 1
    m = m[(m.file >= 0)]
    m = m[(slot[m.index] - ft[m.file]) <= 600]
    m["lat"], m["lon"] = m.lat + m.v / 1000 * (ft[m.file] - m.t) / 111.195, m.lon + m.u / 1000 * (ft[m.file] - m.t) / 111.195 / np.cos(np.radians(m.lat))
    jobs = [(fs[k][2], fs[k][0], fs[k][1], g) for k, g in m.groupby("file")]
    with ThreadPoolExecutor(6) as ex:
        r = [x for x in ex.map(one, jobs) if x is not None]
    if not r:
        return d, 0
    r = pd.concat(r).drop(columns="file")
    r.to_parquet(o)
    return d, len(r)


def choose(m):
    keep = []
    for d, g in m.groupby("day"):
        t = np.sort(g.t[g.tor].to_numpy())
        if not len(t):
            continue
        k = np.searchsorted(t, g.t)
        gap = np.minimum(np.abs(t[np.minimum(k, len(t) - 1)] - g.t), np.abs(t[np.maximum(k - 1, 0)] - g.t))
        g = g[g.tor | ((gap <= 7200) & (g.seen30 >= 2))].copy()
        g["slot"] = (g.t // 600).where(~g.tor, g.t)
        g = g.sort_values("rank", ascending=False).drop_duplicates(["storm", "slot"]).drop(columns="slot")
        keep.append(g)
    return pd.concat(keep)


if __name__ == "__main__":
    src, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    m = choose(pd.read_parquet(src))
    print(len(m), "moments,", int(m.tor.sum()), "of tornado storms", flush=True)
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 4) as p:
        for i, r in enumerate(p.imap_unordered(day, [(d, g, out) for d, g in m.groupby("day")])):
            print(i + 1, *r, flush=True)
