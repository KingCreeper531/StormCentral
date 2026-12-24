"""
One table a day for learning and counting: every storm at every second file (4 minutes), what is known of it by then
(tornado-look/v2/features.py: NOAA's numbers now, their change over 30 minutes, shape, motion, neighbours), NOAA's chances, and the truth.

  PEOPLE=<census file> V3=<published.py's folder> python stormrows.py <storms folder> <out> <work> <list of days> [processes]

Columns with "_" are never an input. _hail1 and so on: minutes from "now" to the storm's next such report (NaN: none within an hour).
<out>/owned-<day>.parquet: which storm got which report.
"""
import functools
import os
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
from scipy.spatial import cKDTree

import reports as R
import outlines
import features as X  # noqa: E402

O = R.O
# In the features but not for use: they tell place, hour or season, and so who reports instead of what falls.
NEVER = ("hour", "lat")


@functools.lru_cache(maxsize=1)
def crowd():
    """People within 10 km of every point of a 0.05° grid."""
    la, lo, n = R.people()
    g = np.zeros((560, 1240), np.float64)  # 24 to 52° N, 127 to 65° W
    k = (la > 24) & (la < 52) & (lo > -127) & (lo < -65)
    np.add.at(g, (((la[k] - 24) / 0.05).astype(int), ((lo[k] + 127) / 0.05).astype(int)), n[k])
    out = np.zeros_like(g)
    for i in range(560):
        c = np.cos(np.radians(24 + (i + 0.5) * 0.05))
        for a in range(-2, 3):
            if 0 <= i + a < 560:
                w = np.sqrt(max(0, 100 - (a * 5.56) ** 2)) / (5.56 * c)
                m = int(w)
                s = np.convolve(g[i + a], np.ones(2 * m + 1), "same")
                out[i] += s
    return out


def crowded(lat, lon):
    i, j = np.clip(((lat - 24) / 0.05).astype(int), 0, 559), np.clip(((lon + 127) / 0.05).astype(int), 0, 1239)
    return crowd()[i, j]


def next_after(track, now, own, k):
    """Minutes from each row's moment to its storm's next report of kind k, NaN when none begins within an hour."""
    out = np.full(len(track), np.nan, np.float32)
    o = own[own[k]].sort_values(["track", "t0"])
    if not len(o):
        return out
    key = o.track.to_numpy() * 1e6 + (o.t0.to_numpy() - o.t0.min())
    me = track * 1e6 + (now - o.t0.min())
    # A row long before the first report would fall into the storm before: held at its own storm's beginning.
    i = np.searchsorted(key, np.maximum(me, track * 1e6 - 1), side="right")
    ok = i < len(o)
    i = np.minimum(i, len(o) - 1)
    lead = o.t0.to_numpy()[i] - now
    ok &= (o.track.to_numpy()[i] == track) & (lead > 0) & (lead <= 3600)
    out[ok] = lead[ok] / 60
    return out


def version3(D, i):
    """NOAA's version 3 for these rows: from the live files since August 2025, from published.py on days of 2023, else NaN."""
    d, new = D.d, D.d["v3"][i]
    hail, wind = np.where(new, d["phail"][i], np.nan), np.where(new, d["pwind"][i], np.nan)
    f = f"{os.environ.get('V3', '')}/{D.day}.parquet"
    if os.path.exists(f):
        z = pd.read_parquet(f)
        at = lambda t, la, lo: np.c_[t * 50.0, la * 111.195, lo * 111.195 * np.cos(np.radians(la))]
        r, k = cKDTree(at(z.minute.to_numpy(), z.lat.to_numpy(), z.lon.to_numpy())).query(at(d["t"][i] // 60, d["lat"][i], d["lon"][i]))
        same = r < 3  # km, in the same minute: the middle of the same outline
        hail, wind = np.where(same, z.ph.to_numpy()[k], np.nan), np.where(same, z.pw.to_numpy()[k], np.nan)
    return hail.astype(np.float32), wind.astype(np.float32)


def one(a):
    folder, out, work, day = a
    f = f"{out}/{day}.parquet"
    if os.path.exists(f) or not os.path.exists(f"{folder}/{day}.parquet"):
        return day, "skipped"
    s = time.time()
    D = outlines.Day(folder, day)
    d = D.d
    if not len(D.first):  # the archive misses some days of 2021
        return day, "no storms"
    q = R.reports(work)
    q = q[(q.t0 >= D.b - 1800) & (q.t0 < D.b + 86400 + 3600)].reset_index(drop=True)
    own = pd.DataFrame(R.owners(D, q), columns=["row", "track", "km"])
    own["t0"] = q.t0.to_numpy()[own.row]
    for k, g in R.KINDS.items():
        own[k] = g(q).to_numpy()[own.row]
    x = X.table(D)
    now = O.ready(d["up"]).astype(float)
    use = (d["t"] >= D.b) & (d["t"] < D.b + 86400) & ((d["t"] - D.b + 60) // 120 % 2 == 0)
    i = np.flatnonzero(use)
    c = {k: v[i] for k, v in x.items() if k not in NEVER}
    c |= {"_" + k: d[k][i].astype(np.float32) for k in ("ptor", "phail", "pwind", "psev", "mesh", "lat", "lon", "east", "south", "vild")}
    c |= {"_" + k: next_after(D.track[i], now[i], own, k) for k in R.KINDS}
    c |= {"_track": D.track[i].astype(np.int32), "_now": now[i], "_t": d["t"][i], "_v3": d["v3"][i], "_people": crowded(d["lat"][i], d["lon"][i]).astype(np.float32)}
    c["_3hail"], c["_3wind"] = version3(D, i)
    n = {k: int(R.KINDS[k](q[(q.t0 >= D.b) & (q.t0 < D.b + 86400)]).sum()) for k in R.KINDS}
    got = {k: int(own[own[k] & (own.t0 >= D.b) & (own.t0 < D.b + 86400)].row.nunique()) for k in R.KINDS}
    t = pa.table(c).replace_schema_metadata({b"there": str(D.there).encode(), b"reports": repr(n).encode(), b"with": repr(got).encode()})
    own.to_parquet(f"{out}/owned-{day}.parquet")
    pq.write_table(t, f + ".part", compression="zstd")
    os.rename(f + ".part", f)
    return day, len(i), n, got, round(time.time() - s)


if __name__ == "__main__":
    folder, out, work, listed = sys.argv[1:5]
    os.makedirs(out, exist_ok=True)
    R.reports(work)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{folder}/{d}.parquet") and not os.path.exists(f"{out}/{d}.parquet")]
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 2) as p:
        for k, r in enumerate(p.imap_unordered(one, [(folder, out, work, d) for d in days])):
            print(k + 1, "/", len(days), *r, flush=True)
