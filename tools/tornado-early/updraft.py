#!/usr/bin/env python3
"""
The updraft's ZDR column at the places of the shared table, from MRMS's merged grids (0.01°, every 5 minutes).

  python updraft.py <tornado-tables folder> <list of days> <out folder> [processes]

One <day>.parquet each, days that are there are skipped. The outcome isn't read: only day, row, time, place, motion, and the chance, for leaving out places under 0.01.

column: km² within 10 km of the place where ZDR is 1 dB or more above the storm's own middle at that height, with 25 dBZ or more there.
The height is the level nearest to 1 km above the melting level (0.3 to 2 km above). The storm's own middle: 20 to 45 dBZ within 15 km;
fewer than 50 such points: 0. Empty: no file in time, or the radars don't see that height.
column_old: the same 10 minutes (two files) before, at the place moved back.
A file counts from its real upload plus 30 s. Copies that came more than a day later: 180 s after their time, melting level 90 minutes.
Files from outside the day's own 12 to 12 UTC aren't opened. Every day is checked against the closed lists right before its first file.
"""
import bisect, datetime as dt, json, os, sys, time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from multiprocessing import get_context

import numba as nb
import numpy as np
import pandas as pd

import grids
from fields import grid

HERE = os.path.dirname(os.path.abspath(__file__))
LEVELS = [*np.arange(1, 3, 0.5), *np.arange(3, 9.5, 0.5)]
CALC, OLDEST, BACK = 30, 900, 2
LEAST = float(os.environ.get("LEAST", 0.01))  # only places whose chance in the table (blend) is that high
words = lambda f: set(open(f).read().split())


def allowed(day, tables):
    """Stops with the reason if this day may not be read."""
    proof = f"{HERE}/../tornado-proof"
    off = json.load(open(f"{proof}/off-limits.json"))
    spans = [s for v in off.values() if isinstance(v, list) for s in v]
    if not spans or day >= min(off["closed_from"], "2026-01-01") or any(a <= day <= b for a, b in spans):
        raise SystemExit(f"{day}: closed")
    if day in words(f"{HERE}/closed-days.txt") | words(f"{proof}/compare-days.txt") | words(f"{tables}/storms/reserve-140.txt"):
        raise SystemExit(f"{day}: closed, compare or reserve")
    if day not in words(f"{proof}/free-days.txt") or day not in words(f"{tables}/open-days/days.txt"):
        raise SystemExit(f"{day}: not an open day")


def files(name, begin, late):
    out = []
    for k in (0, 86400):
        d = dt.datetime.fromtimestamp(begin + k, dt.timezone.utc)
        out += grids.listing(f"CONUS/{name}/{d:%Y%m%d}/")
    return sorted((t, (t + late if up == t + grids.USUAL_DELAY else up) + CALC, key) for t, up, key in out if begin <= t < begin + 86400)


def values(key):
    """The grid's whole numbers and what each of them means."""
    n, bpp, v = grid(grids.get(f"{grids.BUCKET}/{key}").content)
    n = n if bpp == 1 else n[:, ::2].astype(np.uint16) * 256 + n[:, 1::2]
    if n.shape != (3500, 7000):
        raise ValueError(f"shape {n.shape}")
    return n, np.append(v, np.zeros(1 if bpp == 1 else 0)).astype(np.float32)


@nb.njit(cache=True)
def area(z, zt, r, rt, lat, lon):
    ky = 1.11195
    kx = ky * np.cos(np.radians(lat))
    i0, j0 = (55 - lat) * 100 - 0.5, (lon + 130) * 100 - 0.5
    a, b = int(15 / ky) + 1, int(15 / kx) + 1
    own, z10 = np.empty((2 * a + 3) * (2 * b + 3)), np.empty((2 * a + 3) * (2 * b + 3))
    n_own = n_z = all_ = unseen = bare = echo = 0
    for i in range(int(round(i0)) - a, int(round(i0)) + a + 1):
        for j in range(int(round(j0)) - b, int(round(j0)) + b + 1):
            d = np.hypot((i - i0) * ky, (j - j0) * kx)
            if d > 15 or i < 0 or j < 0 or i >= z.shape[0] or j >= z.shape[1]:
                continue
            q, x = rt[r[i, j]], zt[z[i, j]]
            if d <= 10:
                all_ += 1
                unseen += q < -900
                if q >= 25:
                    echo += 1
                    if x > -90:
                        z10[n_z] = x
                        n_z += 1
                    else:
                        bare += 1
            if 20 <= q <= 45 and x > -90:
                own[n_own] = x
                n_own += 1
    if all_ == 0 or unseen > all_ / 2 or (echo >= 20 and bare > echo / 2):
        return np.nan
    if n_own < 50:
        return 0.0
    m = np.median(own[:n_own]) + 1
    return (z10[:n_z] >= m).sum() * kx * ky


def run(day, tables):
    allowed(day, tables)
    begin = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
    q = pd.read_parquet(f"{tables}/open-days/places-{day[:4]}.parquet", columns=["row", "time", "lat", "lon", "east", "north"], filters=[("day", "==", day), ("blend", ">=", LEAST)]).reset_index(drop=True)
    t, la, lo, e, n = (q[c].to_numpy(float) for c in ("time", "lat", "lon", "east", "north"))
    e, n = np.nan_to_num(e), np.nan_to_num(n)
    out = {k: np.full(len(q), np.nan) for k in ("column", "column_old", "height", "age")}
    if not len(q):
        return q[["row"]].assign(**out)
    # The melting level: the newest file that was there.
    melt, zero = files("Model_0degC_Height_00.50", begin, 5400), np.full(len(q), np.nan)
    at = np.searchsorted(np.maximum.accumulate([f[1] for f in melt]), t, "right") - 1 if melt else np.full(len(q), -1)
    for k in np.unique(at[at >= 0]):
        (g, v), w = values(melt[k][2]), np.flatnonzero(at == k)
        zero[w] = v[g[((55 - la[w]) * 100).astype(int).clip(0, 3499), ((lo[w] + 130) * 100).astype(int).clip(0, 6999)]] / 1000
    level = np.full(len(q), np.nan)
    for w in np.flatnonzero(np.isfinite(zero)):
        x = min(LEVELS, key=lambda h: abs(h - zero[w] - 1))
        if zero[w] + 0.3 <= x <= zero[w] + 2:
            level[w] = x
    jobs = {}  # (level, file) → rows, now or before
    lists = {}
    for h in np.unique(level[np.isfinite(level)]):
        z, r = files(f"MergedZdr_{h:05.2f}", begin, 180), files(f"MergedReflectivityQC_{h:05.2f}", begin, 180)
        lists[h] = z, r, [x[0] for x in r]
        seen = np.maximum.accumulate([x[1] for x in z]) if z else []
        for w in np.flatnonzero(level == h):
            k = bisect.bisect_right(seen, t[w]) - 1
            if k < 0 or t[w] - z[k][0] > OLDEST:
                continue
            out["height"][w], out["age"][w] = h, t[w] - z[k][0]
            jobs.setdefault((h, k), []).append((w, "column"))
            if k >= BACK and 480 <= z[k][0] - z[k - BACK][0] <= 780:
                jobs.setdefault((h, k - BACK), []).append((w, "column_old"))

    def load(job):
        z, r, rt = lists[job[0]]
        f = z[job[1]]
        k = bisect.bisect_right(rt, f[0] + 59) - 1
        if k < 0 or f[0] - rt[k] > 300:
            return job, None, None, 0
        try:
            return job, values(f[2]), values(r[k][2]), r[k][1]
        except (AttributeError, ValueError):  # not there any more, or broken
            return job, None, None, 0

    with ThreadPoolExecutor(3) as ex:
        todo = sorted(jobs)
        for c in range(0, len(todo), 6):  # few at a time, for the memory
            for (h, k), z, r, up in ex.map(load, todo[c : c + 6]):
                if z is None:
                    continue
                f = lists[h][0][k]
                for w, name in jobs[h, k]:
                    if up <= t[w]:
                        s = t[w] - f[0]
                        y = la[w] - n[w] * s / 111195
                        out[name][w] = area(*z, *r, y, lo[w] - e[w] * s / (111195 * np.cos(np.radians(la[w]))))
    print(day, len(jobs), "looks", flush=True)
    return q[["row"]].assign(**{k: v.astype(np.float32) for k, v in out.items()})


def one(day, tables, folder):
    o, s = f"{folder}/{day}.parquet", time.time()
    if os.path.exists(o):
        return day, "there"
    for k in range(3):
        try:
            q = run(day, tables)
            break
        except Exception as x:
            if k == 2:
                return day, f"FAILED {type(x).__name__}: {x}"[:200]
            time.sleep(20)
    q.to_parquet(o + ".part", compression="zstd", index=False)
    os.rename(o + ".part", o)
    return day, f"{len(q)} rows, {q.column.notna().mean() if len(q) else 1:.2f} with a number, {time.time() - s:.0f} s"


if __name__ == "__main__":
    tables, days, folder = sys.argv[1:4]
    days = open(days).read().split()
    for d in days:
        allowed(d, tables)
    os.makedirs(folder, exist_ok=True)
    bad = 0
    with ProcessPoolExecutor(int(sys.argv[4]) if len(sys.argv) > 4 else 4, mp_context=get_context("spawn")) as ex:
        for k, f in enumerate(as_completed([ex.submit(one, d, tables, folder) for d in days]), 1):
            d, what = f.result()
            bad += what.startswith("FAILED")
            print(k, "/", len(days), d, what, flush=True)
    sys.exit(bool(bad))
