"""
What the model sees of a storm at a file: NOAA's values now, how they changed over the last 30 minutes, the storm's
shape and motion, and its neighbours in the same file. Nothing from later files, no warning, no report.

  python features.py <ProbSevere folder> <out> <list of days> [processes]     → one table per day for learning
"""
import json
import os
import pickle
import sys
from multiprocessing import Pool

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

import objects as O

LAGS = 15  # files every 2 minutes: half an hour
WINDOW_S = 31 * 60
# Since August 2025 NOAA rounds these to whole numbers; rounding them always keeps old and new days alike.
WHOLE = ("mucape", "mlcape", "ebshear", "srh01", "wind13", "east", "south", "lja", "flash", "cape1030")
NOW = ("mucape", "mlcape", "ebshear", "srh01", "wind13", "mesh", "flash", "flashd", "lja", "maxll", "p98ll", "p98ml", "pwat", "wb0", "cape1030", "size", "beam", "long", "wide", "growth")
CHANGES = ("maxll", "p98ll", "p98ml", "flash", "flashd", "mesh", "size", "wide")


MAP = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "surroundings.json")))


def back(d, track, k):
    """The row k files earlier of the same storm (at most 31 minutes old), or -1."""
    n = len(track)
    i = np.arange(n) - k
    ok = (i >= 0) & (track[np.maximum(i, 0)] == track) & (d["t"] - d["t"][np.maximum(i, 0)] <= WINDOW_S)
    return np.where(ok, i, -1)


def table(D):
    """Column → values, one for each row of the day."""
    d, track, n = D.d, D.track, len(D.track)
    x = {c: np.where(np.isfinite(d[c]), d[c], np.nan).astype(np.float32) for c in NOW}
    surroundings(x, d["v3"])
    for c in WHOLE:
        if c in x:
            x[c] = np.rint(x[c])
    east, north = np.rint(d["east"]).astype(np.float32), -np.rint(d["south"]).astype(np.float32)
    prev = np.stack([np.arange(n)] + [back(d, track, k) for k in range(1, LAGS + 1)])
    age = np.where(prev >= 0, d["t"] - d["t"][prev], 10**9)

    def during(lo, hi):
        """Which files lie so many seconds back (more than lo, at most hi)."""
        return ((age > lo) & (age <= hi)).astype(np.float32)

    def mean(w, m):
        k = m.sum(0)
        return np.divide((w * m).sum(0), k, out=np.full(n, np.nan, np.float32), where=k > 0)

    whole, last10, last5 = during(-1, WINDOW_S), during(-1, 660), during(-1, 300)
    before = {m: during((m - 5) * 60, (m + 1) * 60) for m in (10, 20, 30)}
    for c in CHANGES:
        w = np.nan_to_num(x[c])[prev]
        x[c + "_max30"] = np.where(whole > 0, w, -np.inf).max(0)
        x[c + "_mean30"], x[c + "_mean10"] = mean(w, whole), mean(w, last10)
        # Change: this file and the last 4 minutes against the time before.
        new = mean(w, last5)
        for m, k in before.items():
            x[f"{c}_change{m}"] = new - mean(w, k)
        if c == "p98ll":
            for lim in (6, 10):
                x[f"p98ll_over{lim}"] = ((w >= lim / 1000 - 1e-6) * whole).sum(0)
    # Smoothed motion, how unsteady it is, and the turn over the last half hour.
    u, v, early = east[prev], north[prev], during(900, WINDOW_S)
    u10, v10, uo, vo = mean(u, last10), mean(v, last10), mean(u, early), mean(v, early)
    x["speed"] = np.hypot(u10, v10)
    x["unsteady"] = np.sqrt(np.maximum(mean(u * u, whole) - mean(u, whole) ** 2 + mean(v * v, whole) - mean(v, whole) ** 2, 0))
    x["turned"] = np.arctan2(uo * v10 - vo * u10, uo * u10 + vo * v10) * -57.3  # to the right: positive
    x["slowed"] = np.hypot(uo, vo) - x["speed"]
    x["age"] = np.minimum((d["t"] - d["t"][D.first][track]) / 60, 90)
    x["thin"] = x["wide"] / np.maximum(x["long"], 0.1)
    x["filled"] = d["area"] / np.maximum(np.pi / 4 * x["long"] * x["wide"], 1)
    # The long side against the motion: 0 along, 90 across.
    x["across"] = np.degrees(np.abs(np.arcsin(np.sin(d["turn"] - np.arctan2(v10, u10)))))
    x["hour"] = ((d["t"] / 3600 + d["lon"] / 15) % 24).astype(np.float32)
    x["lat"] = d["lat"]
    x["stp"] = np.clip(x["mlcape"] / 1500, 0, 3) * np.clip(x["srh01"] / 150, 0, 5) * np.clip(x["ebshear"] / 38.9, 0, 2)
    x["ehi"] = np.nan_to_num(x["mlcape"]) * np.nan_to_num(x["srh01"]) / 160000
    # Neighbours: the other storms of the same file.
    names = ("near40", "near100", "p98ll_near", "p98ll_rank", "maxll_near", "flash_near", "size_near", "offmean_right", "offmean_speed", "nearest")
    y = {c: np.full(n, np.nan, np.float32) for c in names}
    order = np.argsort(d["t"], kind="stable")
    for g in np.split(order, np.flatnonzero(np.diff(d["t"][order])) + 1):
        if len(g) < 2:
            for c in ("near40", "near100", "p98ll_near", "maxll_near", "flash_near", "size_near", "offmean_right", "offmean_speed"):
                y[c][g] = 0
            y["p98ll_rank"][g] = 1
            y["nearest"][g] = 300
            continue
        la, lo = d["lat"][g], d["lon"][g]
        c = np.cos(np.radians(la))
        r = np.hypot((la[:, None] - la) * 111.195, (lo[:, None] - lo) * 111.195 * np.sqrt(c[:, None] * c))
        np.fill_diagonal(r, 1e6)
        n40, n100 = r <= 40, r <= 100
        y["near40"][g], y["near100"][g], y["nearest"][g] = n40.sum(1), n100.sum(1), np.minimum(r.min(1), 300)
        for a, b in (("p98ll_near", "p98ll_mean10"), ("maxll_near", "maxll_mean10"), ("flash_near", "flash"), ("size_near", "size")):
            y[a][g] = np.where(n40, np.nan_to_num(x[b][g]), 0).max(1)
        p = np.nan_to_num(x["p98ll_mean10"][g])
        y["p98ll_rank"][g] = 1 - (n100 & (p[None, :] > p[:, None])).sum(1) / np.maximum(n100.sum(1), 1)
        w = np.where(r <= 150, x["size"][g][None, :], 0)
        s = np.maximum(w.sum(1), 1e-6)
        mu, mv = (w @ u10[g]) / s, (w @ v10[g]) / s
        sp = np.maximum(np.hypot(mu, mv), 1)
        some = w.sum(1) > 0
        y["offmean_right"][g] = np.where(some, (u10[g] * mv - v10[g] * mu) / sp, 0)
        y["offmean_speed"][g] = np.where(some, x["speed"][g] - np.hypot(mu, mv), 0)
    x |= y
    return {k: np.asarray(v, np.float32) for k, v in x.items()}


def surroundings(x, new):
    """Values from before ProbSevere 3.0 on the new ones' scale: equal ranks among rotating storms of 2022 (zenodo.org/records/10891478)."""
    for c, (old, now) in MAP.items():
        x[c] = np.where(new, x[c], np.interp(x[c], old, now)).astype(np.float32)


def dull(d):
    """Storms without rotation and with nothing from ProbTor either: never scored, a mark there is out of the question."""
    return (np.nan_to_num(d["maxll"]) < 0.004 - 1e-6) & (np.nan_to_num(d["ptor"]) < 1)


def work(a):
    folder, out, day, tor = a
    o = f"{out}/{day}.parquet"
    if os.path.exists(o):
        return day, -1, 0, 0
    try:
        D = O.Day(folder, day)
    except FileNotFoundError:
        return day, -2, 0, 0
    if not len(D.track):
        return day, 0, 0, 0
    hits = D.hits(tor)
    y = D.right(hits, O.ready(D.d["up"]))
    x = table(D)
    k = np.flatnonzero(~dull(D.d))
    cols = {c: pa.array(v[k]) for c, v in x.items()}
    cols |= {"_y": pa.array(y[k]), "_track": pa.array(D.track[k].astype(np.int32)), "_t": pa.array(D.d["t"][k]), "_up": pa.array(D.d["up"][k]), "_v3": pa.array(D.d["v3"][k])}
    cols |= {"_" + c: pa.array(D.d[c][k].astype(np.float32)) for c in ("ptor", "psev", "phail", "pwind", "lat", "lon", "vild")}
    t = pa.table(cols).replace_schema_metadata({b"hits": pickle.dumps(hits), b"there": str(D.there).encode()})
    pq.write_table(t, o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, len(k), int(y[k].sum()), int(y.sum())


if __name__ == "__main__":
    folder, out, days = sys.argv[1], sys.argv[2], open(sys.argv[3]).read().split()
    os.makedirs(out, exist_ok=True)
    tor = O.tornadoes(os.path.join(folder, ".."))
    by = lambda d: [q for q in tor if O.begins(d) - 14400 < q["t1"] and q["t0"] < O.begins(d) + 86400 + 14400]
    todo = [(folder, out, d, by(d)) for d in days if not os.path.exists(f"{out}/{d}.parquet")]
    with Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 3) as p:
        r = list(p.imap_unordered(work, todo, chunksize=2))
    print(json.dumps({"days": len(r), "rows": sum(max(a[1], 0) for a in r), "right": sum(a[2] for a in r), "right_with_the_dull_ones": sum(a[3] for a in r), "missing": [a[0] for a in r if a[1] == -2]}))
