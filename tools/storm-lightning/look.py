"""
What is known at a place at a moment, for the three ideas of PLAN.md, and what came after.

  PEOPLE=<census file> python look.py <folder> <list of days> [processes]

One parquet a day: 12 times, all places with anything near (storm echo, strokes, flashes or NOAA's chance within about 45 km, or a stroke
afterwards). Columns by idea: a_ strokes and flashes, b_ radar aloft and cloud tops, c_ NOAA's chance; m_ motion (all). With "_": truth and
place, never an input. Only files that were there half a minute before the moment. "Ahead": where the storm that will be here in 10, 20 or 30
minutes is now, by the motion of the rain.
"""
import datetime as dt
import io
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context

import h5py
import numba as nb
import numpy as np
import pandas as pd

import grids_at as G
import fields as F  # noqa: E402  (tornado-early: decoding, motion, values around a place)

LATE, AHEAD, RADII = 300, (0, 10, 20, 30), np.array([10.0, 25.0])
RAIN, TEN, TWENTY = "MergedReflectivityQCComposite_00.50", "Reflectivity_-10C_00.50", "Reflectivity_-20C_00.50"
EAST19 = dt.datetime(2025, 4, 7, 15, tzinfo=G.UTC).timestamp()
SLOW = 30  # seconds from a satellite file's creation to its upload, where that is lost
KY = 2.2239  # km per row of the 0.02° grids
LAT0, LON0, H, W = 55.0, -130.0, 1750, 3500


def cells(lat, lon):
    return ((LAT0 - lat) / 0.02).astype(int), ((lon - LON0) / 0.02).astype(int)


def raster(lat, lon, v=None):
    i, j = cells(np.asarray(lat), np.asarray(lon))
    k = (i >= 0) & (i < H) & (j >= 0) & (j < W)
    g = np.zeros((H, W), np.float32)
    if v is None:
        np.add.at(g, (i[k], j[k]), 1)
    else:
        np.maximum.at(g, (i[k], j[k]), v[k])
    return g


class Echo:
    """A radar product's files of the day."""

    def __init__(self, day, product):
        b = G.R.O.begins(day)
        f = [x for k in (0, 1) for x in G.listing(f"CONUS/{product}/{dt.datetime.fromtimestamp(b + 86400 * k, G.UTC):%Y%m%d}/") if b - 3600 <= x[0] < b + 86400]
        self.files = sorted((t, up, k) for t, up, k in f)

    def at(self, now, back=0, old=900):
        """The newest file there at now; back: the one so many seconds before that one. → grid (half dBZ), stamp; or None."""
        f = [x for x in self.files if x[1] <= now - 30 and x[0] >= now - old - back]
        if not f:
            return None
        x = f[-1] if not back else min(f, key=lambda x: abs(x[0] - (f[-1][0] - back)))
        if back and abs(x[0] - (f[-1][0] - back)) > 200:
            return None
        try:
            return F.coarse(G.get(f"{G.BUCKET}/{x[2]}").content, "ref"), x[0]
        except Exception:
            return None


def satellite(kind, a, b, now):
    """Files of GOES-East whose scan begins between a and b and that were there at now: [(begin, url)]."""
    p, out, h = {"glm": "GLM-L2-LCFA/{:%Y/%j/%H}/", "abi": "ABI-L2-CMIPC/{:%Y/%j/%H}/OR_ABI-L2-CMIPC-M6C13_"}[kind], {}, a // 3600 * 3600
    stamp = lambda k, c: dt.datetime.strptime(re.search(rf"_{c}(\d{{13}})", k)[1], "%Y%j%H%M%S").replace(tzinfo=G.UTC).timestamp()
    while h < b:
        base = f"https://noaa-goes{19 if h >= EAST19 - 3599 else 16}.s3.amazonaws.com/"
        for k, u in re.findall(r"<Key>([^<]*)</Key><LastModified>([^<]*)<", G.get(base, params={"list-type": 2, "prefix": p.format(dt.datetime.fromtimestamp(h, G.UTC))}).text):
            t, c, up = stamp(k, "s"), stamp(k, "c"), dt.datetime.fromisoformat(u.replace("Z", "+00:00")).timestamp()
            up = up if c - 1 <= up < c + 86400 else c + SLOW
            if a <= t < b and up <= now - 30:
                out[t] = base + k
        h += 3600
    return sorted(out.items())


def number(v):
    x, a = v[:], v.attrs  # packed as signed numbers that are meant unsigned
    gone = x == a["_FillValue"] if "_FillValue" in a else np.zeros(x.shape, bool)
    if str(np.asarray(a.get("_Unsigned", b"false")).astype(str)).strip("[]'") == "true":
        x = x.view(x.dtype.str.replace("i", "u"))
    y = x * np.float32(np.ravel(a.get("scale_factor", 1.0))[0]) + np.float32(np.ravel(a.get("add_offset", 0.0))[0])
    return np.where(gone, np.nan, y).astype(np.float32)


def flashes(url):
    try:
        with h5py.File(io.BytesIO(G.get(url).content), "r") as d:
            la, lo = d["flash_lat"][:], d["flash_lon"][:]
            k = (la > 23) & (la < 51) & (lo > -127) & (lo < -64)
            return np.stack([la[k], lo[k]])
    except Exception:
        return None


def seen(lat, lon, km=9.0):
    """tornado-sky's: the scan angles under which GOES-East's grid (75° W) shows a point so many km above the ground."""
    A, B, D = 6378137.0, 6356752.31414, 35786023.0 + 6378137.0
    la, lo = np.radians(lat), np.radians(lon + 75.0)
    e2 = 1 - B * B / A / A
    n, h = A / np.sqrt(1 - e2 * np.sin(la) ** 2), km * 1000
    X, Y, Z = (n + h) * np.cos(la) * np.cos(lo), (n + h) * np.cos(la) * np.sin(lo), (n * (1 - e2) + h) * np.sin(la)
    sx, sy, sz = D - X, -Y, Z
    return np.arcsin(-sy / np.sqrt(sx * sx + sy * sy + sz * sz)), np.arctan(sz / sx)


@nb.njit(cache=True)
def coldest(p, r, c, rows, cols):
    o = np.full(len(r), np.nan, np.float32)
    for i in range(len(r)):
        a, b = int(round(r[i])), int(round(c[i]))
        if a < rows or b < cols or a >= p.shape[0] - rows or b >= p.shape[1] - cols:
            continue
        m = np.float32(400)
        for y in range(a - rows, a + rows + 1):
            for x in range(b - cols, b + cols + 1):
                if p[y, x] < m:
                    m = p[y, x]
        o[i] = m if m < 400 else np.nan
    return o


class Cloud:
    def __init__(self, url, t):
        with h5py.File(io.BytesIO(G.get(url).content), "r") as d:
            self.p, x, y, self.t = np.nan_to_num(number(d["CMI"]), nan=400.0), number(d["x"]), number(d["y"]), t
        self.x0, self.y0 = float(x[0]), float(y[0])

    def top(self, lat, lon, wide):
        x, y = seen(lat, lon)
        return coldest(self.p, (self.y0 - y) / 5.6e-5, (x - self.x0) / 5.6e-5, *((8, 12) if wide else (3, 5)))  # about 25 and 10 km


def moment(P, day, k, src, net):
    """All rows of one time; and how many places were struck where nothing was near."""
    now = G.R.O.begins(day) + 7200 * k + LATE
    j = {n: net.submit(f) for n, f in {
        "chance": lambda: src["chance"].at(now), "s30": lambda: src["s30"].newest(now), "before": lambda: src["s30"].upto(now), "after": lambda: src["s30"].upto(now + 1800), "later": lambda: src["s30"].upto(now + 3600),
        "s5": lambda: src["s5"].newest(now), "rain": lambda: src[RAIN].at(now), "rain0": lambda: src[RAIN].at(now, 600), "ten": lambda: src[TEN].at(now), "ten1": lambda: src[TEN].at(now, 600), "ten2": lambda: src[TEN].at(now, 1200), "twenty": lambda: src[TWENTY].at(now),
        "glm": lambda: satellite("glm", now - 1500, now, now), "abi": lambda: satellite("abi", now - 2400, now, now),
    }.items()}  # fmt: skip
    g = {n: f.result() for n, f in j.items()}
    if any(g[n] is None for n in ("before", "after", "later", "rain", "ten")):
        return None, None
    fl = list(net.map(lambda x: flashes(x[1]), g["glm"][-60:]))
    new = [x for x in fl[-30:] if x is not None]
    old = [x for x in fl[-60:-30] if x is not None]
    pics = g["abi"][::-1]
    want = [pics[0]] + [min(pics, key=lambda x: abs(pics[0][0] - m * 60 - x[0])) for m in (10, 20)] if pics else []
    def cloud(x):
        try:
            return Cloud(x[1], x[0])
        except Exception:
            return None
    pics = list(net.map(cloud, want))
    before, after, later = P.near(*g["before"]), P.near(*g["after"]), P.near(*g["later"])
    ten, t10 = g["ten"]
    empty = np.zeros((H, W), np.float32)
    grid = lambda parts: raster(*np.concatenate(parts, 1)) if parts and sum(x.shape[1] for x in parts) else empty
    flash, flash0 = grid(new), grid(old)
    s30, s5 = (raster(*g[n]) if g[n] is not None and len(g[n][0]) else empty for n in ("s30", "s5"))
    ch = raster(*g["chance"][:3]) if g["chance"] is not None and len(g["chance"][0]) else empty
    some = [x for x in ((ten >= 40), flash > 0, s30 > 0, ch > 0) if x.any()]
    if not some:
        return None, (int(after.sum()), int((after & ~before).sum()), int((after | later).sum()))
    ii, jj = np.nonzero(np.logical_or.reduce(some))
    near = G.cKDTree(G.flat(LAT0 - (ii + 0.5) * 0.02, LON0 + (jj + 0.5) * 0.02)).query(P.xyz, distance_upper_bound=45)[0] <= 45
    use = np.flatnonzero(near)
    out = (int((after & ~near).sum()), int((after & ~before & ~near).sum()), int(((after | later) & ~near).sum()))
    if not len(use):
        return None, out
    lat, lon = P.lat[use], P.lon[use]
    kx = KY * np.cos(np.radians(lat))
    i, c = cells(lat, lon)
    if g["rain0"] is not None:
        u, v, tiles = F.motion(g["rain"][0], g["rain0"][0], g["rain"][1] - g["rain0"][1], i, c, kx)
    else:
        u = v = np.full(len(use), np.nan)
        tiles = np.zeros(len(use))
    u0, v0 = np.nan_to_num(u), np.nan_to_num(v)
    q = {"m_speed": np.hypot(u, v) * 1000, "m_tiles": tiles}

    def around(f, back):
        """The field around where this place's air was `back` seconds before now+0: the storm moves, the place looks upstream."""
        a, b = np.clip(np.rint(i + v0 * back / KY).astype(int), 0, H - 1), np.clip(np.rint(c - u0 * back / kx).astype(int), 0, W - 1)
        return F.around(f, a, b, kx, RADII)

    def put(name, f, back, div=1.0, both=True):
        x = around(f, back)
        q[name + "_10"], q[name + "_25"], q[name + "_m10"] = x[:, 0] / div, x[:, 3] / div, x[:, 2] / div
        if both:
            q[name + "_m25"] = x[:, 5] / div

    for m in AHEAD:
        s = m * 60
        put(f"a_flash{m}", flash, s + 300)  # the middle of the last ten minutes
        put(f"a_s5_{m}", s5, s + 300)
        put(f"b_ten{m}", ten, s + now - t10, 2)
        put(f"c_ch{m}", ch, s + (now - g["chance"][3] if g["chance"] is not None else 0))
    put("a_flashold0", flash0, 900)
    put("a_s30_0", s30, 900)
    for n, m in (("ten1", 0), ("ten2", 0)):
        if g[n] is not None:
            put(f"b_{n}", g[n][0], now - g[n][1], 2)
    if g["twenty"] is not None:
        put("b_twenty0", g["twenty"][0], now - g["twenty"][1], 2)
        put("b_twenty20", g["twenty"][0], 1200 + now - g["twenty"][1], 2)
    put("b_rain0", g["rain"][0], now - g["rain"][1], 2)
    # Distances (km, 99 at most) to the nearest stroke, flash, strong echo aloft and high chance.
    xyz = P.xyz[use]
    def far(la, lo):
        return np.minimum(G.cKDTree(G.flat(la, lo)).query(xyz, distance_upper_bound=99)[0], 99) if len(la) else np.full(len(use), 99.0)
    spots = lambda m: (lambda y, x: far(LAT0 - (y + 0.5) * 0.02, LON0 + (x + 0.5) * 0.02))(*np.nonzero(m))
    q["a_km_stroke"] = far(*g["s30"]) if g["s30"] is not None else np.full(len(use), np.nan)
    q["a_km_flash"], q["b_km_35"], q["b_km_45"] = spots(flash > 0), spots(ten >= 70), spots(ten >= 90)
    q["c_km_any"], q["c_km_50"], q["c_km_80"] = spots(ch > 0), spots(ch >= 50), spots(ch >= 80)
    q["c_there"] = np.full(len(use), float(g["chance"] is not None))
    for n, p in zip((0, 10, 20), pics):
        for m in (0, 20):
            if p is None or (n and m):
                continue
            s = m * 60 + now - p.t
            la, lo = G.R.truth.moved(lat, lon, -u0 * s, -v0 * s)
            q[f"b_cloud{n}_{m}"], q[f"b_cloudwide{n}_{m}"] = p.top(la, lo, False), p.top(la, lo, True)
    for a, b in (("b_cloud10_0", "b_cooled10"), ("b_cloud20_0", "b_cooled20")):
        if a in q:
            q[b] = q[a] - q["b_cloud0_0"]
    for a, b in (("b_ten1_10", "b_grew10"), ("b_ten2_10", "b_grew20")):
        if a in q:
            q[b] = q["b_ten0_10"] - q[a]
    q |= {"_k": np.full(len(use), k), "_place": use, "_known": P.near(*g["s30"])[use] if g["s30"] is not None else np.zeros(len(use), bool), "_before": before[use], "_y30": after[use], "_y60": (after | later)[use]}
    q["_top"] = P.highest(*g["chance"][:3])[0][use] if g["chance"] is not None and len(g["chance"][0]) else np.zeros(len(use))
    q["_own"] = P.highest(*g["chance"][:3])[1][use] if g["chance"] is not None and len(g["chance"][0]) else np.zeros(len(use))
    return pd.DataFrame({n: np.asarray(x, np.float32) if n[0] != "_" or n in ("_top", "_own") else x for n, x in q.items()}), out


def one(a):
    folder, day = a
    o = f"{folder}/{day}.parquet"
    if os.path.exists(o):
        return day, "there"
    s, P = time.time(), G.Places()
    with ThreadPoolExecutor(8) as net:
        src = {"chance": G.Chances(day, 30), "s30": G.Strokes(day, 30), "s5": G.Strokes(day, 5)} | {p: Echo(day, p) for p in (RAIN, TEN, TWENTY)}
        parts, out, times = [], np.zeros(3, int), 0
        for k in range(12):
            q, x = moment(P, day, k, src, net)
            if x is not None:
                times += 1
                out += x
            if q is not None:
                parts.append(q)
    q = pd.concat(parts, ignore_index=True) if parts else pd.DataFrame({"_k": []})
    q.attrs = {"times": times, "outside": out.tolist(), "places": len(P.lat)}
    q.to_parquet(o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, len(q), times, "outside", out.tolist(), round(time.time() - s), "s"


if __name__ == "__main__":
    folder, days = sys.argv[1], open(sys.argv[2]).read().split()
    G.R.allowed(days)
    os.makedirs(folder, exist_ok=True)
    with get_context("spawn").Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 2, maxtasksperchild=8) as p:
        for n, r in enumerate(p.imap_unordered(one, [(folder, d) for d in days if not os.path.exists(f"{folder}/{d}.parquet")])):
            print(n + 1, *r, flush=True)
