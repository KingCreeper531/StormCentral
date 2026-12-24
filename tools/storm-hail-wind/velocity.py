"""
Idea 7: how fast the air in a storm moves towards or away from the nearest radar, from the lowest scan (level 3, product N0G).

  python velocity.py <tables> <storms folder> <out> <list of days> [processes]

One parquet a day, row for row with the table: for rows with version 3's wind chance of FROM and more within FAR_KM of a radar. The
newest file uploaded before the row's moment, begun at most 12 minutes before; and the scan before it. Files are thrown away.
"""
import bisect
import bz2
import datetime as dt
import json
import os
import struct
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import shapely

import outlines
import reports as R
import radar  # noqa: E402

BUCKET = "https://unidata-nexrad-level3.s3.amazonaws.com"
FAR_KM, FROM, OLD_S, AROUND_KM = 150, 5.0, 12 * 60, 10
RADARS = {k: v for k, v in json.load(open(os.path.join(R.HERE, "../tornado-look/radars.json"))).items()}
NAMES = ["top", "top98", "over40", "over50", "rim_top", "rim98", "rim40", "both", "beam_km", "far_km", "filled", "age"]


def decode(raw):
    """A digital radial product → speed in m/s (NaN: nothing or folded) by radial and gate, first azimuth of each radial, km per gate."""
    at = raw.index(b"\xff\xff", 30)
    while struct.unpack(">h", raw[at - 18 : at - 16])[0] not in (154, 99):  # the product's own header: message code first, divider after it
        at = raw.index(b"\xff\xff", at + 1)
    h = raw[at - 18 :]
    least, step = struct.unpack(">hh", h[60:64])  # tenths of a m/s: the speed of code 2, and per code
    sym = struct.unpack(">I", h[108:112])[0] * 2
    body = bz2.decompress(h[120:]) if h[120:122] == b"BZ" else h[sym:]
    if struct.unpack(">h", body[16:18])[0] != 16:
        raise ValueError("another packet")
    _, _, gates, _, _, _, radials = struct.unpack(">hhhhhhh", body[16:30])
    i, out, az = 30, np.zeros((radials, gates), np.uint8), np.zeros(radials)
    for r in range(radials):
        n, a, _ = struct.unpack(">Hhh", body[i : i + 6])
        out[r] = np.frombuffer(body[i + 6 : i + 6 + gates], np.uint8)
        az[r] = (a / 10) % 360
        i += 6 + n
    v = np.where(out < 2, np.nan, least / 10 + (out.astype(np.float32) - 2) * step / 10)
    return v, az


def listing(site, day):
    """[(upload, start, key)] of a UTC day."""
    out = []
    for k, up, _ in radar.listing(BUCKET, f"{site}_N0G_{day:%Y_%m_%d}"):
        t = dt.datetime.strptime(k[-19:], "%Y_%m_%d_%H_%M_%S").replace(tzinfo=R.O.UTC).timestamp()
        if up > t:
            out.append((up, t, k))
    return sorted(out)


def look(v, az, km_gate, spot, ring, moved):
    """The numbers of one storm: spot = the radar, ring = its outline (lat/lon degrees), moved = km east, north since the scan."""
    la, lo = spot
    c = np.cos(np.radians(la))
    x, y = (ring[:, 0] - lo) * 111.195 * c - moved[0], (ring[:, 1] - la) * 111.195 - moved[1]
    if len(x) < 4:
        return [np.nan] * 8 + [np.nan]
    p = shapely.Polygon(np.c_[x, y]).buffer(0)
    wide = p.buffer(AROUND_KM, quad_segs=4)
    b = wide.bounds
    rmax = np.hypot(max(abs(b[0]), abs(b[2])), max(abs(b[1]), abs(b[3])))
    here = b[0] <= 0 <= b[2] and b[1] <= 0 <= b[3]
    rmin = 0 if here else np.hypot(max(b[0], -b[2], 0), max(b[1], -b[3], 0))
    gates = np.arange(max(8, int(rmin / km_gate)), min(v.shape[1], int(rmax / km_gate) + 1), 2)  # every second gate: 0.5 km
    way = np.radians(az + 0.25)
    if here:
        rays = np.arange(len(az))
    else:  # only the rays that can cross the box
        corner = np.arctan2([b[0], b[0], b[2], b[2]], [b[1], b[3], b[1], b[3]])
        mid = np.arctan2(b[0] + b[2], b[1] + b[3])
        half = abs((corner - mid + np.pi) % (2 * np.pi) - np.pi).max()
        rays = np.flatnonzero(abs((way - mid + np.pi) % (2 * np.pi) - np.pi) <= half)
    if not len(gates) or not len(rays):
        return [np.nan] * 9
    r = (gates + 0.5) * km_gate
    X, Y = np.outer(np.sin(way[rays]), r), np.outer(np.cos(way[rays]), r)
    shapely.prepare(p)
    shapely.prepare(wide)
    rim = shapely.contains_xy(wide, X, Y)
    i, j = np.nonzero(rim)
    if not len(i):
        return [np.nan] * 9
    inside = shapely.contains_xy(p, X[i, j], Y[i, j])
    w = v[rays[i], gates[j]]
    s, area = np.abs(w), r[j] * np.radians(0.5) * km_gate * 2
    rim, good = np.ones(len(i), bool), np.isfinite(s)
    top = lambda m, q: float(np.percentile(s[m], q)) if m.sum() >= 8 else np.nan
    over = lambda m, k: float(area[m & (np.nan_to_num(s) >= k * 0.5144)].sum())
    m, rim = inside & good, rim & good
    both = float(np.percentile(w[rim], 98) - np.percentile(w[rim], 2)) if rim.sum() >= 8 else np.nan
    return [top(m, 99.7), top(m, 98), over(m, 40), over(m, 50), top(rim, 99.7), top(rim, 98), over(rim, 40), both, float(m.sum() / max(inside.sum(), 1))]


def one(a):
    tables, storms, out, day = a
    o = f"{out}/{day}.parquet"
    if os.path.exists(o):
        return day, "there"
    s0 = time.time()
    q = pq.read_table(f"{tables}/{day}.parquet", columns=["_t", "_now", "_lat", "_lon", "_east", "_south", "_track", "_3wind"]).to_pandas()
    res = np.full((len(q), 2 * len(NAMES)), np.nan, np.float32)
    want = np.flatnonzero(np.nan_to_num(q._3wind.to_numpy()) >= FROM)
    names, spots = list(RADARS), np.array([v[:2] for v in RADARS.values()], float)
    files_read = 0
    if len(want):
        D = outlines.Day(storms, day)
        ring = {(k, t): i for i, (k, t) in enumerate(zip(D.track.tolist(), D.d["t"].tolist()))}
        km = np.stack([R.truth.km(la, lo, q._lat.to_numpy()[want], q._lon.to_numpy()[want]) for la, lo in spots], 1)
        near, far = km.argmin(1), km.min(1)
        d0 = dt.date.fromisoformat(day)
        lists = {}
        for r in np.unique(near[far <= FAR_KM]):
            lists[r] = sorted(x for k in (0, 1) for x in listing(names[r], d0 + dt.timedelta(days=k)))
        jobs = defaultdict(list)  # file → [(row, slot)]
        for i, r, f in zip(want, near, far):
            if f > FAR_KM or not lists[r]:
                continue
            now, fs = q._now.iat[i], lists[r]
            k = bisect.bisect_right(fs, (now - 30, 9e18, ""))
            ready = [x for x in fs[max(0, k - 6) : k] if x[1] >= now - OLD_S - 360]
            ready.sort(key=lambda x: x[1])
            if ready and ready[-1][1] >= now - OLD_S:
                for slot, x in enumerate(ready[::-1][:2]):
                    jobs[r, x[2], x[1]].append((i, slot, f))
        files_read = len(jobs)

        def work(job):
            (r, key, start), rows = job
            try:
                v, az = decode(radar.get(f"{BUCKET}/{key}").content)
            except Exception:
                return []
            got, known = [], {}
            for i, slot, f in rows:
                j = ring.get((int(q._track.iat[i]), int(q._t.iat[i])))
                if j is None:
                    continue
                w = (q._t.iat[i] - start) / 1000
                k = int(q._track.iat[i])  # a storm is looked at once in each file
                n = known[k] = known[k] if k in known else look(v, az, 0.25, spots[r], np.asarray(D.ring[j], float).reshape(-1, 2) / 100, (np.nan_to_num(q._east.iat[i]) * w, -np.nan_to_num(q._south.iat[i]) * w))
                got.append((i, slot, n[:8] + [f * np.sin(np.radians(0.5)) + f * f / 17000, f, n[8], (q._now.iat[i] - start) / 60]))
            return got

        with ThreadPoolExecutor(5) as ex:
            for got in ex.map(work, jobs.items()):
                for i, slot, n in got:
                    res[i, slot * len(NAMES) : (slot + 1) * len(NAMES)] = n
    r = pd.DataFrame(res, columns=["v_" + n for n in NAMES] + ["v0_" + n for n in NAMES])
    r.to_parquet(o + ".part")
    os.rename(o + ".part", o)
    return day, len(want), "rows wanted,", int(r.v_top98.notna().sum()), "measured,", files_read, "files", round(time.time() - s0), "s"


if __name__ == "__main__":
    tables, storms, out, listed = sys.argv[1:5]
    os.makedirs(out, exist_ok=True)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{tables}/{d}.parquet") and not os.path.exists(f"{out}/{d}.parquet")]
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 2) as p:
        for k, r in enumerate(p.imap_unordered(one, [(tables, storms, out, d) for d in days])):
            print(k + 1, "/", len(days), *r, flush=True)
