"""
Ten numbers of the whole storm from the full Level 2 volumes, as they could be known at one moment.

  python whole.py <jobs.parquet> <out.parquet> [processes]
  jobs: name, t (the moment, s since 1970), lat, lon (storm list's place at t), u, v (motion, m/s), site (radar, three letters)

A "picture" at a time holds, for every elevation, the newest cut whose last ray lay CALC_S before it. "Before" is the picture 10
minutes earlier. Everything is moved with the storm to its place at the cut's own time.
"""
import datetime as dt
import io
import os
import struct
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "tornado-look")]
import level2 as L  # noqa: E402
import look as K  # noqa: E402
import radar  # noqa: E402
from storms import RADARS  # noqa: E402

UTC = dt.timezone.utc
CALC_S = 15 + 30  # the last ray's piece, and the calculation
BACK_S, OLD_S = 600, 600  # the trend's step; how old a cut may be
BEHIND, RIGHT = 5.0, 3.7  # where the tornado usually is, km (tornado-proof/judge.py)
NAMES = ("depth", "depth_change", "mid", "vrot_change", "tilt", "column", "column_change", "overhang", "cross", "top_div")
HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"


def altitude(buf):
    """Radar's height above the sea, km, from the volume block of the first radial."""
    for at in L.records(buf)[:4]:
        for b in L.radials(L._unpack(buf, at) or b""):
            n = struct.unpack(">H", b[30:32])[0]
            for p in struct.unpack(f">{n}I", b[32 : 32 + 4 * n]):
                if b[p + 1 : p + 4] == b"VOL":
                    return struct.unpack(">h", b[p + 16 : p + 18])[0] / 1000
    return np.nan


def freezing(t, places):
    """Height of 0 C above the sea, km, at [(lat, lon)], from the newest HRRR run (begun 2 to 5 h before) that was uploaded by the hour of t."""
    import eccodes as E
    import pyproj

    for lag in (3, 4, 5, 6):
        run = dt.datetime.fromtimestamp((t // 3600 - lag + 1) * 3600, UTC)
        key = f"{HRRR}/hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{lag:02d}.grib2"
        idx = radar.get(key + ".idx")
        if idx is None:
            continue
        # Only what was there at the hour's start; a file copied days later has lost its time and counts 2 hours after its run.
        up = dt.datetime.strptime(idx.headers["Last-Modified"], "%a, %d %b %Y %H:%M:%S %Z").replace(tzinfo=UTC).timestamp()
        if (up if up < run.timestamp() + 86400 else run.timestamp() + 7200) > t // 3600 * 3600:
            continue
        rows = [l.split(":") for l in idx.text.strip().split("\n")]
        i = next((i for i, l in enumerate(rows) if l[3] == "HGT" and l[4] == "0C isotherm"), None)
        if i is None:
            continue
        raw = radar.get(key, {"Range": f"bytes={rows[i][1]}-{int(rows[i + 1][1]) - 1}"}).content
        h = E.codes_new_from_message(raw)
        z = E.codes_get_values(h).reshape(E.codes_get(h, "Ny"), E.codes_get(h, "Nx"))
        E.codes_release(h)
        p = pyproj.Proj(proj="lcc", lat_1=38.5, lat_2=38.5, lat_0=38.5, lon_0=-97.5, R=6371229)
        x0, y0 = p(-122.719528, 21.138123)
        out = []
        for la, lo in places:
            x, y = p(lo, la)
            a, b = round((y - y0) / 3000), round((x - x0) / 3000)
            out.append(float(z[a, b]) / 1000 if 0 <= a < z.shape[0] and 0 <= b < z.shape[1] and 0 < z[a, b] < 9000 else np.nan)
        return out
    return [np.nan] * len(places)


def xy(site, lat, lon):
    la, lo = RADARS[site]
    b, d, a = np.radians(lat), np.radians(lon - lo), np.radians(la)
    az = np.arctan2(np.sin(d) * np.cos(b), np.cos(a) * np.sin(b) - np.sin(a) * np.cos(b) * np.cos(d))
    r = 2 * 6371 * np.arcsin(np.sqrt(np.sin((b - a) / 2) ** 2 + np.cos(a) * np.cos(b) * np.sin(d / 2) ** 2))
    return r * np.sin(az), r * np.cos(az)


def newest(cuts, field, when):
    """Lowest to highest: the newest cut of each elevation that was there at `when`."""
    out = []
    for c in sorted((c for c in cuts if field in c and when - OLD_S <= c["end"] <= when - CALC_S), key=lambda c: -c["end"]):
        if all(abs(c["el"] - o["el"]) > 0.25 for o in out):
            out.append(c)
    return sorted(out, key=lambda c: c["el"])


def turning(cuts, at):
    """The rotation at every height: the lowest within 7 km of the place, the others within 5 km of that one."""
    out, a = [], None
    for c in cuts:
        px, py = at(c["t"])
        if a:
            px, py = px + a[0], py + a[1]
        if L.height(np.hypot(px, py), c["el"]) > 9:
            break
        r = K.rotation(c, px, py, 5 if a else 7)
        if not r or not np.isfinite(r[0]["vrot"]):
            continue
        q, (sx, sy) = r[0], at(c["t"])
        q["ox"], q["oy"] = q["x"] - sx, q["y"] - sy
        if a is None:
            a = q["ox"], q["oy"]
        out.append(q)
    return out


def depth(rot, least=10):
    """Longest connected column with at least `least` m/s, one weaker tilt in between allowed, km."""
    best, first, last, gap = 0.0, None, None, 0
    for q in rot:
        if q["vrot"] >= least:
            first = q["h"] if first is None else first
            last, gap = q["h"], 0
            best = max(best, last - first)
        elif first is not None:
            gap += 1
            if gap > 1:
                first, gap = None, 0
    return best


def heights(rot, a, b):
    return [q for q in rot if a <= q["h"] <= b]


def column(cuts, at, zero):
    """Area with ZDR 1 dB above the storm's own middle at that height, about 1 km above the melting level, km²."""
    best = None
    for c in cuts:
        x, y = at(c["t"])
        h = L.height(np.hypot(x, y), c["el"])
        if zero + 0.3 <= h <= zero + 2 and (best is None or abs(h - zero - 1) < best[0]):
            best = abs(h - zero - 1), c, x, y
    if best is None:
        return np.nan
    _, c, x, y = best
    q = K.Cut(c, "ZDR", x, y)
    if min(q.v.shape) < 8:
        return np.nan
    ref, rho, far = q.other("REF"), q.other("RHO"), np.hypot(q.x - x, q.y - y)
    z = K._five(q.v)
    own = z[(ref >= 20) & (ref <= 45) & (rho >= 0.9) & (far <= 15)]
    if np.isfinite(own).sum() < 100:
        return 0.0  # looked at, and hardly any echo there
    m = (z >= np.nanmedian(own) + 1) & (ref >= 25) & (rho >= 0.8) & (far <= 10)
    return float((q.r * (q.r[1] - q.r[0]) * np.median(np.diff(q.az)) * m).sum())


G = np.arange(-10, 10.1, 1.0)
GX, GY = (a[np.hypot(*np.meshgrid(G, G)) <= 10] for a in np.meshgrid(G, G))


def on_grid(c, x, y):
    q = K.Cut(c, "REF", x, y)
    if min(q.v.shape) < 8:
        return None
    X, Y = x + GX, y + GY
    r, a = np.hypot(X, Y), np.arctan2(X, Y)
    i = np.rint(((a - q.az[0] + np.pi) % (2 * np.pi) - np.pi) / np.median(np.diff(q.az))).astype(int)
    j = np.rint((r - q.r[0]) / (q.r[1] - q.r[0])).astype(int)
    ok = (i >= 0) & (i < q.v.shape[0]) & (j >= 0) & (j < q.v.shape[1])
    return np.where(ok, np.nan_to_num(q.v[np.clip(i, 0, q.v.shape[0] - 1), np.clip(j, 0, q.v.shape[1] - 1)], nan=-30), np.nan)


def overhang(cuts, at):
    """km² with 40 dBZ or more between 4 and 9 km height over less than 30 dBZ in the lowest beam (below 2.5 km)."""
    low, up = None, []
    for c in cuts:
        x, y = at(c["t"])
        h = L.height(np.hypot(x, y), c["el"])
        if low is None:
            if h > 2.5:
                return np.nan
            low = on_grid(c, x, y)
            if low is None:
                return np.nan
        elif 4 <= h <= 9:
            g = on_grid(c, x, y)
            if g is not None:
                up.append(g)
    if not up:
        return np.nan
    return float(((low < 30) & (np.nanmax(np.stack(up), 0) >= 40)).sum())


def top_divergence(cuts, at):
    """Largest rise of the speed along a beam over at most 15 km, above 8 km height, m/s (third highest beam)."""
    best = np.nan
    for c in cuts:
        x, y = at(c["t"])
        if not 8 <= L.height(np.hypot(x, y), c["el"]) <= 15:
            continue
        best = 0.0 if best != best else best
        q = K.Cut(c, "VEL", x, y)
        if min(q.v.shape) < 8 or np.isfinite(q.v).sum() < 200:
            continue
        v = K._three(L.dealias(q.v, c["nyq"]))
        v = np.where(np.hypot(q.x - x, q.y - y) <= 12, v, np.nan)
        n = int(15 / (q.r[1] - q.r[0]))
        rise = np.zeros(len(v))
        for i, b in enumerate(v):
            k = np.flatnonzero(np.isfinite(b))
            if len(k) < 8:
                continue
            for p in range(0, len(k), 2):
                w = b[k[p] : k[p] + n]
                rise[i] = max(rise[i], np.nanmax(w) - b[k[p]])
        best = max(best, float(np.sort(rise)[-3]))
    return best


def numbers(cuts, t, x, y, u, v, zero):
    """u, v in km/s; x, y: where the tornado usually is, at t."""
    at = lambda q: (x + u * (q - t), y + v * (q - t))
    o = {}
    vel, old = newest(cuts, "VEL", t), newest(cuts, "VEL", t - BACK_S)
    zdr, zold = newest(cuts, "ZDR", t), newest(cuts, "ZDR", t - BACK_S)
    ref = newest(cuts, "REF", t)
    now, was = turning(vel, at), turning(old, at)
    mean = lambda q: float(np.mean([r["vrot"] for r in q])) if q else np.nan
    o["depth"] = depth(now) if len(now) >= 3 else np.nan
    o["depth_change"] = o["depth"] - depth(was) if len(was) >= 3 else np.nan
    o["mid"] = mean(heights(now, 3, 6))
    o["vrot_change"] = mean(heights(now, 1, 6)) - mean(heights(was, 1, 6))
    low = [q for q in now if q["h"] <= 2 and q["vrot"] >= 8][:1]
    up = [q for q in heights(now, 3, 5.5) if q["vrot"] >= 8]
    o["tilt"] = float(np.mean([np.hypot(q["ox"] - low[0]["ox"], q["oy"] - low[0]["oy"]) for q in up])) if low and up else np.nan
    o["column"] = column(zdr, at, zero)
    o["column_change"] = o["column"] - column(zold, at, zero)
    o["overhang"] = overhang(ref, at)
    o["cross"] = np.nan
    if zdr and zdr[0]["el"] < 0.75:
        r = K.rain(zdr[0], *at(zdr[0]["t"]))
        if r is not None:
            f = K.arc_and_foot(r, *at(zdr[0]["t"]), u, v)
            if "sep" in f:
                o["cross"] = -f["sep"] * np.sin(np.radians(f["sep_turn"]))
    o["top_div"] = top_divergence(vel, at)
    o["low"] = now[0]["vrot"] if now else np.nan
    o["cuts"], o["newest"] = len(vel), t - max((c["end"] for c in cuts if c["end"] <= t - CALC_S), default=np.nan)
    return o


_lists = {}


def volumes(site, d):
    if (site, d) not in _lists:
        _lists[site, d] = radar.volumes(("K" + site) if len(site) == 3 else site, d)
    return _lists[site, d]


def one(j):
    o = dict(name=j["name"])
    a = time.time()
    try:
        t = j["t"]
        days = {dt.datetime.fromtimestamp(q, UTC).date() for q in (t - BACK_S - OLD_S - 420, t)}
        vs = {k: f for d in days for k, f in volumes(j["site"], d).items() if t - BACK_S - OLD_S - 60 <= k <= t - CALC_S - 20}
        if not vs:
            return o | dict(why="no volume")
        with ThreadPoolExecutor(5) as ex:
            bufs = [b for b in ex.map(L.fetch, vs.values()) if b]
        o["mb"], o["files"], o["load_s"] = sum(map(len, bufs)) / 1e6, len(bufs), time.time() - a
        a, c = time.time(), time.process_time()
        x, y = xy(j["site"], j["lat"], j["lon"])
        u, v = j["u"] / 1000, j["v"] / 1000
        s = np.hypot(u, v)
        e, n = (u / s, v / s) if s > 0.001 else (0, 0)
        x, y = x + RIGHT * n - BEHIND * e, y - RIGHT * e - BEHIND * n
        o["km"] = d = float(np.hypot(x, y))
        half = np.degrees(np.arcsin(min(0.99, K.HALF_KM / max(d, K.HALF_KM * 1.02))))
        cuts = [q for b in bufs for q in L.volume(b, np.degrees(np.arctan2(x, y)) % 360, half + 3, top=20)]
        zero = j["zero"] - altitude(bufs[0])
        o |= numbers(cuts, t, x, y, u, v, zero) | dict(zero=zero)
        o["work_s"], o["cpu_s"] = time.time() - a, time.process_time() - c
    except Exception as e:  # one broken storm mustn't stop the rest
        o["why"] = f"{type(e).__name__}: {e}"[:200]
    return o


def zeros(g):
    h, g = g
    try:
        return g.assign(zero=freezing(int(h) * 3600, list(zip(g.lat, g.lon))))
    except Exception as e:
        print("no melting level:", int(h), type(e).__name__, e, flush=True)
        return g.assign(zero=np.nan)


if __name__ == "__main__":
    src, out, *n = sys.argv[1:]
    n = int(n[0]) if n else 4
    j = pd.read_parquet(src)
    with ThreadPoolExecutor(8) as ex:
        j = pd.concat(ex.map(zeros, j.groupby(j.t // 3600)))
    j = j.sort_values(["site", "t"]).to_dict("records")
    rows, begin = [], time.time()
    with Pool(n) as p:
        for i, r in enumerate(p.imap_unordered(one, j, chunksize=2)):
            rows.append(r)
            if i % 50 == 49:
                pd.DataFrame(rows).to_parquet(out)
                print(i + 1, "/", len(j), round(time.time() - begin), "s", flush=True)
    pd.DataFrame(rows).to_parquet(out)
    print(len(rows), "storms", round(time.time() - begin), "s")
