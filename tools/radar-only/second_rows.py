"""
The measured rotation for each row, as version 1's second step reads it (tornado-look/v2/netjoin.py, READ=tornado): where the storm's tornado
usually is, in the turning's maps of every look of the last 12 minutes, the newest counts; highest and mean of half an hour beside it.

  python second_rows.py <rows> <folder of first.py> <out of read.py>[,<another>] <days.txt> <out>      <day>.parquet: row, first, the nine numbers

A look counts from its last used ray + 15 seconds + 40 to calculate. Rows under a first chance of 0.004 say nothing, as in version 1.
Without the network one thing differs from netjoin.py: if two cut-outs of one scan hold the place, the one with the higher rotation counts.
No outcome is read.
"""
import os
import sys
import types
from multiprocessing import Pool

import numpy as np
import pandas as pd

import read as V  # noqa: F401  (sets the paths)
import stand_in as S
import scan

LOW, READY_S, OLD_S = 0.004, 55, 720
AZ, RG = (np.arange(8) + 0.5) * 7.5 - 30, (np.arange(15) + 0.5) * 4 - 30
TURN = ["t_shear", "t_vrot", "t_jump", "t_shear2", "t_vrot2", "t_jump2", "t_cc", "t_max30", "t_mean30"]


def chosen(day, folder, first):
    """A day's rows at LOW and above. If `folder` is a file (`pack` below), they come from there, and `first` isn't needed."""
    if folder.endswith(".parquet"):
        return pd.read_parquet(folder, filters=[("day", "==", day)]).drop(columns="day")
    p = np.load(f"{first}/chances/{day}.npy")
    d = pd.read_parquet(f"{folder}/{day}.parquet", columns=["storm", "t", "lat", "lon", "east", "north"])
    assert len(d) == len(p)
    row = np.flatnonzero(p >= LOW)
    return d.iloc[row].assign(row=row, first=p[row])


def one(a):
    day, folder, first, looks, out = a
    d = chosen(day, folder, first)
    d = S.J.at_tornado(d.reset_index(drop=True))
    d = d.sort_values("t", kind="stable", ignore_index=True)
    t, la0, lo0, ea, no = (d[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north"))
    n, x = len(d), {k: np.full(len(d), np.nan, np.float32) for k in TURN}
    age, best, total, many = np.full(n, 1e9), np.full(n, -np.inf), np.zeros(n), np.zeros(n)
    f = [f"{q}/{day}.parquet" for q in looks if os.path.exists(f"{q}/{day}.parquet")]
    assert len(f) == 1, (day, f)
    k_ = pd.read_parquet(f[0])
    k_ = k_[["site", "start", "end", "az", "km", "turn"]].dropna() if "turn" in k_ else k_[:0]  # a day without any look has no columns
    for q in k_.itertuples():
        ready = q.end + READY_S
        k = np.arange(np.searchsorted(t, ready), np.searchsorted(t, ready + 1800))
        if not len(k):
            continue
        dt = t[k] - q.start
        la = la0[k] - no[k] * dt / 1000 / 111.195
        lo = lo0[k] - ea[k] * dt / 1000 / (111.195 * np.cos(np.radians(la0[k])))
        s = scan.SITES.index(q.site) if isinstance(scan.SITES, list) else int(np.flatnonzero(np.asarray(scan.SITES) == q.site)[0])
        az, far = scan.bearing(scan.SLAT[s], scan.SLON[s], la, lo)
        da, dr = (az - q.az + 180) % 360 - 180, far - q.km
        ok = (np.abs(da) <= 28) & (np.abs(dr) <= 28)
        k, da, dr = k[ok], da[ok], dr[ok]
        if not len(k):
            continue
        g = np.frombuffer(q.turn, "<f2").reshape(7, 8, 15).astype(np.float32)
        r = np.maximum(q.km + RG, 1)
        off = np.hypot(dr[:, None, None] - RG[None, None, :], np.radians(da[:, None, None] - AZ[None, :, None]) * r[None, None, :])
        close = off <= np.maximum(7, off.min((1, 2))[:, None, None] + 0.1)
        v = np.where(close[None], np.nan_to_num(g, nan=-np.inf)[:, None], -np.inf).reshape(7, len(k), -1)
        top = v.max(2)
        top[6] = np.take_along_axis(v[6], v[0].argmax(1)[:, None], 1)[:, 0]  # where the shear is highest
        top[~np.isfinite(top)] = np.nan
        old = t[k] - q.start
        w = (old <= OLD_S) & ((old < age[k]) | ((old == age[k]) & (np.nan_to_num(top[1], nan=-1) > np.nan_to_num(x["t_vrot"][k], nan=-1))))
        for name, z in zip(TURN[:7], top):
            x[name][k[w]] = z[w]
        age[k[w]] = old[w]
        has = np.isfinite(top[1])
        best[k[has]] = np.maximum(best[k[has]], top[1][has])
        total[k[has]] += top[1][has]
        many[k[has]] += 1
    got = many > 0
    x["t_max30"][got], x["t_mean30"][got] = best[got], total[got] / many[got]
    pd.DataFrame({"row": d.row, "first": d["first"]} | x).sort_values("row").to_parquet(f"{out}/{day}.parquet", index=False)
    return day, n, float(np.isfinite(x["t_vrot"])[d["first"].to_numpy() >= 0.0112].mean()) if n else 0


if __name__ == "__main__":
    if sys.argv[1] == "pack":  # pack <rows> <folder of first.py> <days.txt> <file>: what another machine needs
        _, _, folder, first, listed, out = sys.argv
        pd.concat([chosen(d, folder, first).assign(day=d) for d in open(listed).read().split()], ignore_index=True).to_parquet(out, compression="zstd", index=False)
        raise SystemExit
    folder, first, looks, listed, out = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    with Pool(4) as p:
        r = p.map(one, [(d, folder, first, looks.split(","), out) for d in open(listed).read().split()], chunksize=2)
    r = pd.DataFrame(r, columns=["day", "rows", "read"])
    print(len(r), "days", r.rows.sum(), "rows; with rotation, of 100 at a first chance of 0.0112 and more:", round(100 * np.average(r.read.fillna(0), weights=r.rows), 1))
