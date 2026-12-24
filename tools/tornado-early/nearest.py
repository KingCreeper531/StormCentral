"""
ProbSevere's storm nearest to each place: what NOAA says about it and how that changed over the last half hour.

  python nearest.py <tables> <folder> <list of days> [processes]

One parquet a day, row for row with the table of places.py. Used is the last file that was uploaded when the place could be
seen. The storm is the one whose outline, moved on to that moment, is nearest, up to 10 km; inside several outlines, the one
with the nearest middle. Without one everything but p_km is empty. The numbers are those of tornado-look/v2/features.py.
Only files from 35 minutes before the day to its end are read.
"""
import bisect
import datetime as dt
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context

import numpy as np
import orjson
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

import places  # noqa: F401  (its paths)
import fetch as F  # noqa: E402
import features as X  # noqa: E402
import objects as O  # noqa: E402
import probsevere as P  # noqa: E402
import shapely  # noqa: E402

FAR = 10
SKIP = ("hour", "lat", "beam")  # known from the place itself, or missing in some years


def read(day, folder):
    """The day's files, in the shape objects.Day reads. Returns [(valid, upload)] of the files that could be read."""
    b, d = O.begins(day), dt.date.fromisoformat(day)
    fs = [f for k in (0, 1) for f in P.files(d + dt.timedelta(days=k)) if b - 35 * 60 <= f[0] < b + 86400]
    with ThreadPoolExecutor(8) as ex:
        got = list(ex.map(F.one, [(k, t, up) for t, up, k in fs]))
    n = [len(g[2]) for g in got]
    v = np.array([r for g in got for r in g[2]], float).reshape(-1, len(F.NAMES))
    c = {k: pa.array(v[:, i].astype(np.int64 if k == "id" else np.float32)) for i, k in enumerate(F.NAMES)}
    c |= {"t": pa.array(np.repeat([g[0] for g in got], n).astype(np.int64)), "up": pa.array(np.repeat([g[1] for g in got], n).astype(float)), "v3": pa.array(np.repeat([g[4] is True for g in got], n).astype(bool))}
    c["ring"] = pa.array([r for g in got for r in g[3]], pa.list_(pa.int16()))
    t = pa.table(c).replace_schema_metadata({b"files": orjson.dumps([[g[0], g[1], m] for g, m in zip(got, n)])})
    pq.write_table(t, f"{folder}/{day}.parquet")
    pq.write_table(t[:0].replace_schema_metadata({b"files": b"[]"}), f"{folder}/{d + dt.timedelta(days=1)}.parquet")
    return sorted((g[0], g[1]) for g in got if isinstance(g[4], bool)), sum(not isinstance(g[4], bool) for g in got)


def one(a):
    tables, folder, day = a
    o = f"{folder}/{day}.parquet"
    if os.path.exists(o):
        return day, "there"
    q = pq.read_table(f"{tables}/{day}.parquet", columns=["_seen", "_lat", "_lon", "_row"]).to_pandas()
    with tempfile.TemporaryDirectory() as tmp:
        fs, bad = read(day, tmp)
        D = O.Day(tmp, day)
    d = D.d
    if not len(d["t"]):  # the archive misses some days of 2020 and 2021: the loader leaves the other columns empty
        pd.DataFrame({"p_km": np.full(len(q), np.nan, np.float32), "p_mid": np.full(len(q), np.nan, np.float32), "_row": q._row.to_numpy()}).to_parquet(o)
        return day, len(q), len(fs), bad, "no storms"
    x = X.table(D)
    x = {"p_" + k: v for k, v in x.items() if k not in SKIP}
    for k in ("ptor", "psev", "phail", "pwind"):
        x["p_" + k] = d[k].astype(np.float32)
    v, prev = np.nan_to_num(d["ptor"]), np.stack([X.back(d, D.track, k) for k in range(X.LAGS + 1)])
    x["p_ptor_max30"] = np.where(prev >= 0, v[prev], 0).max(0).astype(np.float32)
    old = X.back(d, D.track, 10)
    x["p_ptor_change20"] = np.where(old >= 0, v - v[old], np.nan).astype(np.float32)
    shape = []
    for r in D.ring:
        r = np.asarray(r, float).reshape(-1, 2) / 100
        shape.append(shapely.Polygon(r) if len(r) > 3 else shapely.Point(r[0]))
    shape = np.array(shape, object)
    at = pd.Series(np.arange(len(d["t"]))).groupby(d["t"]).indices
    # Uploads can overtake each other: at each moment the newest file among those already there.
    ups = sorted((u + 30, t) for t, u in fs)
    newest = np.maximum.accumulate([t for _, t in ups]) if ups else []
    pick, far, mid, late = np.full(len(q), -1), np.full(len(q), np.nan), np.full(len(q), np.nan), np.full(len(q), np.nan)
    for s, g in q.groupby("_seen"):
        k = bisect.bisect_right(ups, (s, 9e18)) - 1
        if k < 0 or s - newest[k] > 20 * 60:
            continue
        i, w, rows = at.get(newest[k], []), (s - newest[k]) / 1000, g.index.to_numpy()
        late[rows], far[rows], mid[rows] = w * 1000 / 60, 99, 99
        if not len(i):
            continue
        # Each place moved back by the storm's motion instead of the outline moved on: the same distance.
        e, n = np.nan_to_num(d["east"][i]) * w, -np.nan_to_num(d["south"][i]) * w
        la, lo = g._lat.to_numpy()[:, None], g._lon.to_numpy()[:, None]
        c = np.cos(np.radians(la))
        m = np.hypot((d["lat"][i] - la) * 111.195 + n, (d["lon"][i] - lo) * 111.195 * c + e)
        for r in range(len(g)):
            near = np.flatnonzero(m[r] < FAR + d["long"][i] + 5)
            if not len(near):
                continue
            cc = c[r, 0]
            pt = shapely.points((lo[r, 0] - e[near] / 111.195 / cc) * cc, la[r, 0] - n[near] / 111.195)
            sh = shapely.transform(shape[i[near]], lambda z: z * [cc, 1])
            y = shapely.distance(sh, pt) * 111.195
            j = np.lexsort((m[r][near], np.round(y, 2)))[0]
            far[rows[r]], mid[rows[r]] = y[j], m[r][near[j]]
            if y[j] <= FAR:
                pick[rows[r]] = i[near[j]]
    out = {k: np.where(pick >= 0, v[pick], np.nan).astype(np.float32) for k, v in x.items()}
    out |= {"p_km": far.astype(np.float32), "p_mid": np.where(pick >= 0, mid, np.nan).astype(np.float32), "_late": late.astype(np.float32), "_row": q._row.to_numpy()}
    pd.DataFrame(out).to_parquet(o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, len(q), len(fs), bad, round(float(np.mean(pick >= 0)), 3), round(float(np.nanmedian(late)), 1) if len(q) else None


if __name__ == "__main__":
    tables, folder, listed = sys.argv[1:4]
    os.makedirs(folder, exist_ok=True)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{tables}/{d}.parquet") and not os.path.exists(f"{folder}/{d}.parquet")]
    with get_context("spawn").Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 2, maxtasksperchild=10) as p:
        for k, r in enumerate(p.imap_unordered(one, [(tables, folder, d) for d in days])):
            print(k + 1, "/", len(days), *r, flush=True)
