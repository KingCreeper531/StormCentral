"""
What the network last said about each storm's place: joins scan.py's looks to the rows of chains.py.

  python netjoin.py <folder of looks> <table folder> <out> <list of days> <tables the looks were picked from> <scores> <lowest chance> [<folder with rotation>…]

A look counts for 12 minutes from when it could have been there: the uploads of its Level III files and the
last ray it uses plus 15 seconds (radar data comes in pieces during the scan); then 40 seconds to
calculate. The place in the network's map is where the
storm was at the scan, moved back with its motion. The rotation measured in the same scans (turn.py) is read at the
same place; it may lie beside the looks or in folders of its own.

READ=tornado reads both where the storm's tornado usually is (the common judge's at_tornado) instead of at the list's place.
"""
import base64
import glob
import json
import os
import re
import sys
from multiprocessing import Pool

import numpy as np

import scan
import train as T

CALC_S, OLD_S, PIECE_S = 40, 720, 15
AZ = (np.arange(8) + 0.5) * 7.5 - 30
RG = (np.arange(15) + 0.5) * 4 - 30


def picked(tables, scores, low, d):
    """Storm → the times at which its chance was at `low` or above."""
    t, on = T.Table(tables, d, ["_track", "_up"]), {}
    for k in np.flatnonzero(np.load(f"{scores}/all-{d}.npy") >= low):
        on.setdefault(int(t.track[k]), []).append(t.c["_up"][k])
    return {k: np.array(v) for k, v in on.items()}


def measured(folders):
    """(file, storm, azimuth) → the rotation's maps, 7 × 8 × 15."""
    out = {}
    for f in (f for g in folders for f in glob.glob(f"{g}/*.jsonl")):
        for l in open(f):
            r = json.loads(l)
            for q in r.get("turn", []):
                out[(r["key"], q[0], q[1])] = np.frombuffer(base64.b64decode(q[3]), "<f2").reshape(7, 8, 15)
    return out


def looks(folder, tables, scores, low, more=()):
    """
    day → list of (ready, start, radar, azimuth, km, whole chip's logit, map, inner layer).

    Only looks that would have been made then: the storm was picked at a file that was there from 4 minutes before the scan
    until its files came. scan.py also looks into the gaps between two such times, which nobody could have known.
    """
    out, on = {}, {}
    turns = measured([folder, *more])
    ends = {}
    for f in glob.glob(f"{folder}/ends*.json"):
        ends |= json.load(open(f))
    for f in glob.glob(f"{folder}/*.jsonl"):
        for l in open(f):
            r = json.loads(l)
            end = r.get("end") or ends.get(r["key"])
            if r.get("looks") and not end:
                raise SystemExit(f"no time of the last ray for {r['key']}")
            s = re.search(r"/K(\w{3})/", r["key"])[1]
            if r["day"] not in on:
                on[r["day"]] = picked(tables, scores, low, r["day"])
            for q in r.get("looks", []):
                w = on[r["day"]].get(q[0])
                if w is None or not ((w >= r["start"] - 240) & (w <= r["up"])).any():
                    continue
                out.setdefault(r["day"], []).append((max(r["up"], end + PIECE_S) + CALC_S, r["start"], s, q[1], q[2] / 1000, q[3], np.frombuffer(base64.b64decode(q[7]), "<f2").reshape(8, 15), np.frombuffer(base64.b64decode(q[8]), "<f2"), turns.get((r["key"], q[0], q[1]))))
    return out


NAMES = ("n_here", "n_wide", "n_chip", "n_max30", "n_mean30", "n_count", "n_age", "n_km")
# The rotation's lowest tilt, its second one, the lowest correlation coefficient; then the strongest and the mean of half an hour.
TURN = ("t_shear", "t_vrot", "t_jump", "t_shear2", "t_vrot2", "t_jump2", "t_cc", "t_max30", "t_mean30")


def at_tornado(c):
    """Latitude and longitude of the table's rows, moved as the common judge does it."""
    import pandas as pd

    import report as R

    d = R.J.at_tornado(pd.DataFrame({k: c["_" + k].astype(float) for k in ("lat", "lon", "east", "north")}))
    return d["lat"].to_numpy(), d["lon"].to_numpy()


def one(a):
    d, ls, folder, out = a
    t = T.Table(folder, d, ["_track", "_up", "_lat", "_lon", "_east", "_north"])
    c, n = t.c, len(t.track)
    if os.environ.get("READ") == "tornado":
        c = c | dict(zip(("_lat", "_lon"), at_tornado(c)))
    x = {k: np.full(n, np.nan, np.float32) for k in NAMES + TURN}
    tbest, tsum, tn = np.full(n, -np.inf), np.zeros(n), np.zeros(n)
    best, sums = np.full(n, -np.inf), np.zeros(n)
    x["n_count"][:] = 0
    age = np.full(n, 1e9)
    order = np.argsort(c["_up"], kind="stable")
    up = c["_up"][order]
    for ready, start, s, az0, far0, logit, m, h, g in ls:
        k = order[np.searchsorted(up, ready) : np.searchsorted(up, ready + 1800)]
        if not len(k):
            continue
        dt = c["_up"][k] - start
        la = c["_lat"][k] - c["_north"][k] * dt / 1000 / 111.195
        lo = c["_lon"][k] - c["_east"][k] * dt / 1000 / (111.195 * np.cos(np.radians(c["_lat"][k])))
        az, far = scan.bearing(*scan.RADARS[s], la, lo)
        da, dr = (az - az0 + 180) % 360 - 180, far - far0
        ok = (np.abs(da) <= 28) & (np.abs(dr) <= 28)
        k, da, dr, far = k[ok], da[ok], dr[ok], far[ok]
        if not len(k):
            continue
        r = np.maximum(far0 + RG, 1)
        off = np.hypot(dr[:, None, None] - RG[None, None, :], np.radians(da[:, None, None] - AZ[None, :, None]) * r[None, None, :])
        small = off.min((1, 2))[:, None, None]
        close = off <= np.maximum(7, small + 0.1)
        flat = np.where(close, m, -np.inf).reshape(len(k), -1)
        here, wide = flat.max(1), np.where(off <= np.maximum(15, small + 0.1), m, -np.inf).max((1, 2))
        a = c["_up"][k] - start
        fresh = a <= OLD_S
        new = fresh & (a < age[k])
        # Two chips of one scan can hold the place: the higher one counts.
        same = fresh & (a == age[k]) & (here > x["n_here"][k])
        w = new | same
        j = k[w]
        x["n_here"][j], x["n_wide"][j], x["n_chip"][j], x["n_km"][j] = here[w], wide[w], logit, far[w]
        age[j] = a[w]
        if g is None:
            for q in TURN[:7]:
                x[q][j] = np.nan
        else:
            v = np.where(close[None], np.nan_to_num(g, nan=-np.inf)[:, None], -np.inf).reshape(7, len(k), -1)
            top = v.max(2)
            top[6] = np.take_along_axis(v[6], v[0].argmax(1)[:, None], 1)[:, 0]  # where the shear is highest
            top[~np.isfinite(top)] = np.nan
            for q, z in zip(TURN[:7], top):
                x[q][j] = z[w]
            has = np.isfinite(top[1])
            tbest[k[has]] = np.maximum(tbest[k[has]], top[1][has])
            tsum[k[has]] += top[1][has]
            tn[k[has]] += 1
        best[k] = np.maximum(best[k], here)
        sums[k] += here
        x["n_count"][k] += 1
    x["n_age"] = np.where(age < 1e9, age / 60, np.nan)
    got = x["n_count"] > 0
    x["n_max30"][got], x["n_mean30"][got] = best[got], sums[got] / x["n_count"][got]
    got = tn > 0
    x["t_max30"][got], x["t_mean30"][got] = tbest[got], tsum[got] / tn[got]
    np.savez(f"{out}/{d}.npz", **x)
    return d, n, float(np.isfinite(x["n_here"]).mean())


if __name__ == "__main__":
    src, folder, out, listed, tables, scores, low, *more = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    ls = looks(src, tables, scores, float(low), more)
    with Pool(4) as pool:
        r = pool.map(one, [(d, ls.get(d, []), folder, out) for d in T.days(folder, listed)])
    print(len(r), "days; rows with a look", round(float(np.average([a[2] for a in r], weights=[a[1] for a in r])), 3))
