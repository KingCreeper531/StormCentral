"""
What lightning and cloud tops say at each place of path 2, from files that were there at the row's `time`:

  python columns.py <sky folder of get.py> <places.parquet> <out folder> [list of days]

One parquet a day, one row for each row of the places (`day` and `row` name it). Looking back, the place moves back with its motion.
Empty means: files were missing. Zero flashes means: the files were there and held none.
"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import numba as nb
import numpy as np
import pandas as pd
import zstandard

ROWS, COLS, STEP = 1500, 2500, 5.6e-5
TOP_KM = 9.0  # height at which the cloud top is looked up: fits the radar's echo tops best; see ROUNDS.md
WINDOWS = np.array([0, 300, 600, 1200, 2400.0])  # seconds back from the newest file
RADII = np.array([8.0, 15.0, 30.0])
BACK = (0, 5, 10, 15, 20, 30)  # minutes before the newest picture
A, B, H = 6378137.0, 6356752.31414, 35786023.0 + 6378137.0


def seen(lat, lon, km):
    """The scan angles (x, y) under which GOES-East's fixed grid (75° W) shows a point so many km above the ground."""
    la, lo = np.radians(lat), np.radians(lon + 75.0)
    e2 = 1 - B * B / A / A
    n, h = A / np.sqrt(1 - e2 * np.sin(la) ** 2), km * 1000
    X, Y, Z = (n + h) * np.cos(la) * np.cos(lo), (n + h) * np.cos(la) * np.sin(lo), (n * (1 - e2) + h) * np.sin(la)
    sx, sy, sz = H - X, -Y, Z
    return np.arcsin(-sy / np.sqrt(sx * sx + sy * sy + sz * sz)), np.arctan(sz / sx)


def pixel(lat, lon, corner, km):
    x, y = seen(lat, lon, km)
    return (corner[1] - y) / STEP, (x - corner[0]) / STEP


@nb.njit(cache=True)
def count(t, la, lo, area, fj, ready, T, now, lat, lon, east, north, W, R):
    """Flashes per row, window and radius, and for 15 km and 10 minutes: sums of logarithms of area and energy, largest area, small ones."""
    n = len(T)
    c, more = np.zeros((n, len(W) - 1, len(R)), np.float32), np.zeros((n, 5), np.float32)
    for i in range(n):
        a, b = np.searchsorted(t, now[i] - W[-1]), np.searchsorted(t, now[i])
        k = 111.195 * np.cos(np.radians(lat[i]))
        for j in range(a, b):
            if ready[j] > T[i]:
                continue
            y = (la[j] - lat[i]) * 111.195
            if abs(y) > 150:
                continue
            s = T[i] - t[j]
            y += north[i] * s / 1000
            x = (lo[j] - lon[i]) * k + east[i] * s / 1000
            d = np.sqrt(x * x + y * y)
            if d > R[-1]:
                continue
            w = 0
            while now[i] - t[j] >= W[w + 1]:
                w += 1
                if w == len(W) - 1:
                    break
            if w == len(W) - 1:
                continue
            for r in range(len(R)):
                c[i, w, r] += d <= R[r]
            if w < 2 and d <= 15:
                more[i, 0] += 1
                more[i, 1] += np.log(max(area[j], 50.0))
                more[i, 2] += np.log(max(fj[j], 0.5))
                more[i, 3] = max(more[i, 3], area[j])
                more[i, 4] += area[j] < 200
    return c, more


@nb.njit(cache=True)
def tops(p, r, c, J, out):
    """Per place in one picture, in kelvins and km: see NAMES. J: km per pixel, east and north, for rows and columns."""
    for i in range(len(r)):
        if not (30 <= r[i] < p.shape[0] - 30 and 40 <= c[i] < p.shape[1] - 40):
            out[i] = np.nan
            continue
        r0, c0 = int(round(r[i])), int(round(c[i]))
        m8 = m15 = m40 = 400.0
        big = 0.0
        far = 0.0
        ring = 0.0
        nr = 0
        cold = 0.0
        cell = abs(J[i, 0, 0] * J[i, 1, 1] - J[i, 0, 1] * J[i, 1, 0])
        for q in range(2):
            level = ring / max(nr, 1) - 5.0  # second time round: what is 5 K colder than the ring
            over = 0.0
            for a in range(max(0, r0 - 30), min(p.shape[0], r0 + 31)):
                for b in range(max(0, c0 - 40), min(p.shape[1], c0 + 41)):
                    x = J[i, 0, 0] * (a - r[i]) + J[i, 0, 1] * (b - c[i])
                    y = J[i, 1, 0] * (a - r[i]) + J[i, 1, 1] * (b - c[i])
                    d = np.sqrt(x * x + y * y)
                    if d > 40:
                        continue
                    v = p[a, b] / 2.0 + 170 if p[a, b] else 263.0
                    if q == 0:
                        if d <= 8:
                            m8 = min(m8, v)
                        if d <= 15 and v < m15:
                            m15, far = v, d
                        if d <= 25:
                            big = max(big, v)
                        m40 = min(m40, v)
                        cold += cell * (v < 213)
                        if d >= 20:
                            ring += v
                            nr += 1
                    elif d <= 20 and v < level:
                        over += cell
        out[i, 0], out[i, 1], out[i, 2], out[i, 3], out[i, 4], out[i, 5], out[i, 6], out[i, 7] = m8, m15, m40, ring / nr, big, cold, over, far


NAMES = ("min8", "min15", "min40", "ring", "warm25", "cold_km2", "over_km2", "far")


def pictures(f):
    z = np.load(f)
    at = np.r_[0, np.cumsum(z["size"])]
    raw = z["pics"]
    return z["when"], z["corner"], lambda k: np.frombuffer(zstandard.ZstdDecompressor().decompress(raw[at[k] : at[k + 1]].tobytes(), max_output_size=ROWS * COLS), np.uint8).reshape(ROWS, COLS)


def day(sky, q, top=TOP_KM):
    d = q.day.iloc[0]
    T, lat, lon, e, n = (q[c].to_numpy(float) for c in ("time", "lat", "lon", "east", "north"))
    out = {"day": q.day.to_numpy(), "row": q.row.to_numpy()}
    # Lightning: the newest file that was there, and whether the ones before it were.
    fl = pd.read_parquet(f"{sky}/{d}.files.parquet").sort_values("t")
    ft, fr = fl.t.to_numpy(), fl.ready.to_numpy()
    now = np.full(len(q), np.nan)
    have = np.zeros((len(q), len(WINDOWS) - 1))
    for u in np.unique(T):
        ok = ft[(ft > u - 3600) & (ft < u) & (fr <= u)]
        k = T == u
        if len(ok):
            now[k] = ok[-1] + 20
            have[k] = np.histogram(ok[-1] + 20 - ok - 10, WINDOWS)[0] / (np.diff(WINDOWS) / 20)
    fresh = T - now < 300
    g = pd.read_parquet(f"{sky}/{d}.glm.parquet")
    c, m = count(*(g[k].to_numpy(float) for k in ("t", "lat", "lon", "area", "fj", "ready")), T, np.nan_to_num(now), lat, lon, e, n, WINDOWS, RADII)
    c[~(fresh[:, None] & (have >= 0.9))] = np.nan
    m[~(fresh & (have[:, :2] >= 0.9).all(1))] = np.nan
    for w, a in enumerate(("0_5", "5_10", "10_20", "20_40")):
        for r, b in enumerate(RADII):
            out[f"g_n{int(b)}_{a}"] = c[:, w, r]
    k = np.where(m[:, 0] > 0, m[:, 0], np.nan)
    out |= {"g_area": m[:, 1] / k, "g_energy": m[:, 2] / k, "g_area_max": np.log(np.maximum(m[:, 3], 50)) + 0 * k, "g_small": m[:, 4] / k, "g_age": T - now}
    # Clouds.
    when, corner, pic = pictures(f"{sky}/{d}.abi.npz")
    v = np.full((len(BACK), len(q), len(NAMES)), np.nan, np.float32)
    first = np.array([max((j for j in np.flatnonzero((when[:, 1] <= u) & (when[:, 0] > u - 900))), default=-1) for u in T]) if len(when) else np.full(len(q), -1)
    todo = {}
    for j in np.unique(first[first >= 0]):
        rows = np.flatnonzero(first == j)
        for b, back in enumerate(BACK):
            i = int(np.argmin(abs(when[:, 0] - when[j, 0] + 60 * back)))
            if abs(when[i, 0] - when[j, 0] + 60 * back) <= 90:
                todo.setdefault(i, []).append((b, rows))
    for i in sorted(todo):
        p = pic(i)
        for b, rows in todo[i]:
            s = T[rows] - when[i, 0] - 100  # the scan takes about 150 s from north to south
            la, lo = lat[rows] - n[rows] * s / 111195, lon[rows] - e[rows] * s / 111195 / np.cos(np.radians(lat[rows]))
            r0, c0 = pixel(la, lo, corner, top)
            rn, cn = pixel(la + 1 / 111.195, lo, corner, top)
            re, ce = pixel(la, lo + 1 / 111.195 / np.cos(np.radians(la)), corner, top)
            M = np.stack([np.stack([re - r0, rn - r0], -1), np.stack([ce - c0, cn - c0], -1)], 1)  # pixels per km east, north
            x = np.zeros((len(rows), len(NAMES)), np.float32)
            tops(p, r0, c0, np.linalg.inv(M), x)
            v[b, rows] = x
    for b, back in enumerate(BACK):
        for a, name in enumerate(NAMES):
            if back == 0 or name in ("min8", "min15", "ring", "cold_km2", "over_km2"):
                out[f"c_{name}" + (f"_{back}" if back else "")] = v[b, :, a]
    out["c_age"] = np.where(first >= 0, T - when[first, 0], np.nan)
    return pd.DataFrame(out).astype({k: np.float32 for k in out if k not in ("day", "row")})


def one(a):
    sky, places, folder, d = a
    o = f"{folder}/{d}.parquet"
    if not os.path.exists(o):
        q = pd.read_parquet(places, filters=[("day", "==", d)])
        if not len(q):
            return d, "no places"
        x = day(sky, q)
        x.to_parquet(o + ".part", compression="zstd")
        os.rename(o + ".part", o)
        return d, len(x), "rows; without lightning files", int(x.g_n15_0_5.isna().sum()), "without a picture", int(x.c_min15.isna().sum())
    return d, "there"


if __name__ == "__main__":
    sky, places, folder = sys.argv[1:4]
    os.makedirs(folder, exist_ok=True)
    days = open(sys.argv[4]).read().split() if len(sys.argv) > 4 else sorted(set(pd.read_parquet(places, columns=["day"]).day))
    days = [d for d in days if os.path.exists(f"{sky}/{d}.abi.npz")]
    with ProcessPoolExecutor(4, mp_context=get_context("spawn")) as p:
        for r in p.map(one, [(sky, places, folder, d) for d in days]):
            print(*r, flush=True)
