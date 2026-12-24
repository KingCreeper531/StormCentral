"""
The measured low-level wind around each place, row for row with path 2's shared table.

  python columns.py <places folder> <nvw folder> <asos folder> <out folder> <list of days> [processes]

Only what could be read at the row's `time` is used: a profile from its upload, a station's report 10 minutes after its time.
v_  the nearest usable profile (up to 150 km, scan begun at most 30 minutes before) joined to the nearest station's wind
s_  the stations alone
"""
import glob
import os
import sys
from multiprocessing import get_context

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

import days as D

Z = np.array([10, 100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 6000.0])
FAR, OLD, CALC = 150, 1800, 30
S_LATE, S_OLD, S_FAR = int(os.environ.get("S_LATE", 600)), 2700, 100


def ball(lat, lon):
    a, o = np.radians(np.asarray(lat, float)), np.radians(np.asarray(lon, float))
    return 6371.0 * np.stack([np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)], 1)


def profiles(f):
    """Every profile on the heights Z (without the lowest, which is the station's): wind, error; NaN where nothing was measured near."""
    q = pd.read_parquet(f)
    q = q[(q.h > 20) & (q.h < 7000)].sort_values(["radar", "up", "h"], kind="stable")
    key = q.radar.astype(str) + q.scan.astype("int64").astype(str)
    at = np.flatnonzero(np.r_[True, key.to_numpy()[1:] != key.to_numpy()[:-1]])
    end = np.r_[at[1:], len(q)]
    h, u, v, e = (q[c].to_numpy(float) for c in ("h", "u", "v", "err"))
    U = np.full((len(at), len(Z), 2), np.nan)
    err = np.full(len(at), np.nan)
    for i, (a, b) in enumerate(zip(at, end)):
        # The same height twice (two ways of measuring): together, the surer one more.
        hh, k = np.unique(h[a:b], return_inverse=True)
        w = 1 / np.maximum(e[a:b], 0.5) ** 2
        s = np.bincount(k, w)
        x, y = np.bincount(k, w * u[a:b]) / s, np.bincount(k, w * v[a:b]) / s
        U[i, :, 0], U[i, :, 1] = np.interp(Z, hh, x), np.interp(Z, hh, y)
        gap = np.abs(Z[:, None] - hh).min(1)
        U[i, gap > np.where(Z < 1200, 180, 600)] = np.nan
        low = h[a:b] <= 1000
        err[i] = e[a:b][low].mean() if low.any() else np.nan
    f = q.iloc[at]
    return pd.DataFrame({"radar": f.radar.to_numpy(), "scan": f.scan.to_numpy(float), "up": f.up.to_numpy(float), "lat": f.lat.to_numpy(float), "lon": f.lon.to_numpy(float), "err": err}), U


def newest(who, when, n, ask, cut):
    """Index of the newest thing of `ask` (a number, or -1) from `cut` or before; who/when sorted by both."""
    if not len(who):
        return np.full(np.shape(ask), -1)
    big = 1e11
    k = np.searchsorted(who * big + when, ask * big + cut, side="right") - 1
    ok = (k >= 0) & (ask >= 0)
    k = np.where(ok, k, 0)
    return np.where(ok & (who[k] == ask), k, -1)


def srh(U, cx, cy, top):
    """Helicity from the ground to the height `top` (m²/s²). U: rows × heights × 2."""
    n = int(np.flatnonzero(Z == top)[0]) + 1
    u, v = U[:, :n, 0] - cx[:, None], U[:, :n, 1] - cy[:, None]
    return (u[:, 1:] * v[:, :-1] - u[:, :-1] * v[:, 1:]).sum(1)


def bunkers(U):
    """The usual guess for a right-moving storm, where the place's own motion is missing."""
    m = np.nanmean(U[:, 5:], 1)
    s = U[:, -1] - U[:, 5]
    n = np.maximum(np.hypot(s[:, 0], s[:, 1]), 1e-6)[:, None]
    return m + 7.5 * np.stack([s[:, 1], -s[:, 0]], 1) / n


def wind(U, cx, cy, pre):
    """The columns of one profile per row; U with the station's wind at the lowest height."""
    at = lambda z: U[:, int(np.flatnonzero(Z == z)[0])]
    sh = lambda z: np.hypot(*(at(z) - U[:, 0]).T)
    o = {"srh500": srh(U, cx, cy, 500), "srh1": srh(U, cx, cy, 1000), "srh3": srh(U, cx, cy, 3000), "sh500": sh(500), "sh1": sh(1000), "sh3": sh(3000), "sh6": sh(6000)}
    d, r = at(500) - U[:, 0], U[:, 0] - np.stack([cx, cy], 1)
    a = np.degrees(np.arccos(np.clip((d * r).sum(1) / np.maximum(np.hypot(*d.T) * np.hypot(*r.T), 1e-6), -1, 1)))
    o["angle"] = 90 - np.abs(a - 90)  # 90: the inflow lies across the shear, all of the turning is taken in lengthwise
    o["inflow"] = np.hypot(*r.T)
    low = U[:, 1:6] - np.stack([cx, cy], 1)[:, None]
    o["inflow500"] = np.hypot(*low.mean(1).T)
    # How much of the helicity is lengthwise: 1 is all of it.
    ds = np.diff(U[:, :6], axis=1)
    o["share500"] = np.clip(o["srh500"] / np.maximum((np.hypot(ds[..., 0], ds[..., 1]) * np.hypot(*(0.5 * (U[:, 1:6] + U[:, :5]) - np.stack([cx, cy], 1)[:, None]).transpose(2, 0, 1))).sum(1), 1), -1, 1)
    return {pre + k: v for k, v in o.items()}


def stations(f):
    q = pd.read_parquet(f).sort_values(["id", "t"], kind="stable").reset_index(drop=True)
    who, first = np.unique(q.id.to_numpy().astype(str), return_index=True)
    q["n"] = np.searchsorted(who, q.id.to_numpy().astype(str))
    return q, q.iloc[first][["lat", "lon", "z"]].reset_index(drop=True)


def near(q, st, xyz, time, k=8, has="u"):
    """The k nearest stations' newest usable report with a wind: distances, rows of q (-1: none)."""
    s = q[q[has].notna()]
    keep = np.unique(s.n)
    d, i = cKDTree(ball(st.lat[keep], st.lon[keep])).query(xyz, k)
    r = newest(s.n.to_numpy(), s.t.to_numpy(float), len(st), keep[i], (time - S_LATE - CALC)[:, None])
    r = np.where((r >= 0) & (time[:, None] - s.t.to_numpy()[r] <= S_OLD) & (d <= S_FAR), s.index.to_numpy()[r], -1)
    return d, r


def first(ok):
    return np.where(ok.any(1), ok.argmax(1), -1)


def one(a):
    places, nvw, asos, out, day = a
    o = f"{out}/{day}.parquet"
    if os.path.exists(o):
        return day, "there"
    q = places
    t, n = q.time.to_numpy(float), np.arange(len(q))
    xyz = ball(q.lat, q.lon)
    P, U = profiles(f"{nvw}/{day}.parquet")
    rd = P.groupby("radar", sort=True)[["lat", "lon"]].first()
    P["n"] = np.searchsorted(rd.index.to_numpy(), P.radar.to_numpy())
    d, i = cKDTree(ball(rd.lat, rd.lon)).query(xyz, 6)
    p = newest(P.n.to_numpy(), P.up.to_numpy(), len(rd), i, (t - CALC)[:, None])
    whole = np.isfinite(U[:, 1:8]).all((1, 2))  # 100 m to 1 km
    good = (p >= 0) & (d <= FAR) & (t[:, None] - P.scan.to_numpy()[p] <= OLD) & whole[p]
    st, where = stations(f"{asos}/{day}.parquet")
    sd, sr = near(st, where, xyz, t)
    cx, cy = q.east.to_numpy(float), q.north.to_numpy(float)
    c = {}
    k, j = first(good), first(sr >= 0)
    pk, sk = np.where(k >= 0, p[n, k], 0), np.where(j >= 0, sr[n, j], 0)
    X = U[pk].copy()
    X[:, 0] = st[["u", "v"]].to_numpy(float)[sk]
    lost = (cx == 0) & (cy == 0)
    with np.errstate(all="ignore"):
        b = bunkers(X)
    cx, cy = np.where(lost, b[:, 0], cx), np.where(lost, b[:, 1], cy)
    c |= wind(X, cx, cy, "v_")
    c["v_km"], c["v_err"] = d[n, k], P.err.to_numpy()[pk]
    no = (k < 0) | (j < 0)
    c = {x: np.where(no, np.nan, y) for x, y in c.items()}
    c["_age"] = np.where(k >= 0, (t - P.scan.to_numpy()[pk]) / 60, np.nan)
    c["_have"] = np.where(k >= 0, d[n, k], np.nan)
    c["_station_km"] = np.where(j >= 0, sd[n, j], np.nan)
    c["_near100"] = ((d <= 100) & good & (t[:, None] - P.scan.to_numpy()[p] <= 1200)).any(1)
    r = pd.DataFrame(c).astype(np.float32)
    r["row"] = q.row.to_numpy()
    r.to_parquet(o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, len(q), "profile", round(1 - float((k < 0).mean()), 3), "station", round(1 - float((j < 0).mean()), 3)


def table(folder, ds):
    q = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(f"{folder}/*.parquet"))], ignore_index=True)
    return q[q.day.isin(D.allowed(ds))]


if __name__ == "__main__":
    folder, nvw, asos, out = sys.argv[1:5]
    ds = open(sys.argv[5]).read().split()
    os.makedirs(out, exist_ok=True)
    q = table(folder, ds)
    ready = lambda d: all(os.path.exists(f"{x}/{d}.parquet") for x in (nvw, asos))
    jobs = [(g, nvw, asos, out, d) for d, g in q.groupby("day") if ready(d) and not os.path.exists(f"{out}/{d}.parquet")]
    with get_context("spawn").Pool(int(sys.argv[6]) if len(sys.argv) > 6 else 2) as p:
        for r in p.imap_unordered(one, jobs):
            print(*r, flush=True)
