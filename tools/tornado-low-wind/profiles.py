"""
The radars' own wind profiles (Level III product NVW) of some days, one parquet a day (12 to 12 UTC).

  python profiles.py <folder> <list of days> [processes]

One row per radar, profile and height: height above the radar's ground (m), wind towards east and north (m/s), its error (m/s),
the slant range (km). `scan`: when the volume began (the time in the name), `up`: when the file could be read.
Of each radar the newest file at every 8 minutes is read, which is about every second one.
"""
import bisect
import datetime as dt
import json
import os
import re
import struct
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context

import numpy as np
import pandas as pd
import requests

import days as D

BUCKET = "https://unidata-nexrad-level3.s3.amazonaws.com/"
UTC = dt.timezone.utc
EVERY, BEFORE = 480, 1800
LATE = 12 * 60  # only an upload more than a day after the scan is a later copy: then the slow end of the usual delay. Otherwise the real time counts, however late
RADARS = [*json.load(open(os.path.join(D.HERE, "../tornado-look/radars.json"))), "HDC", "GRK"]
S = requests.Session()
S.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=48))


def get(url, **kw):
    for k in range(5):
        try:
            r = S.get(url, timeout=60, **kw)
            if r.status_code == 200:
                return r
            if r.status_code in (403, 404):
                return None
        except requests.RequestException:
            pass
        time.sleep(2**k)
    raise RuntimeError(url)


def files(radar, day):
    b = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
    out = []
    for k in (0, 1):
        d = dt.date.fromisoformat(day) + dt.timedelta(days=k)
        x = get(BUCKET, params={"list-type": 2, "prefix": f"{radar}_NVW_{d:%Y_%m_%d}_"}).text
        for key, up in re.findall(r"<Key>([^<]*)</Key><LastModified>([^<]*)", x):
            t = dt.datetime.strptime(key[8:27], "%Y_%m_%d_%H_%M_%S").replace(tzinfo=UTC).timestamp()
            up = dt.datetime.fromisoformat(up.replace("Z", "+00:00")).timestamp()
            out.append((up if t < up < t + 86400 else t + LATE, t, key))
    out.sort()
    ups, pick = [x[0] for x in out], set()
    for t in np.arange(b - BEFORE, b + 86400 + 1800, EVERY):
        k = bisect.bisect_right(ups, t) - 1
        if k >= 0:
            pick.add(k)
    return [(radar, *out[k]) for k in sorted(pick) if out[k][1] > b - 3600]


ROW = re.compile(rb"P    (\d{3})  +(-?[\d.]+) +(-?[\d.]+) +(NA|-?[\d.]+) +(\d{3}) +(\d{3}) +([\d.]+) +(NA|-?[\d.]+) +([\d.]+) +([\d.]+)")


def parse(b):
    """(lat, lon, radar's height in m, [height above sea (m), u, v (m/s), error (m/s), slant range (km)])."""
    k = b.find(b"\xff\xff", 40)
    lat, lon, ft = struct.unpack(">iih", b[k + 2 : k + 12])
    rows = []
    for m in ROW.finditer(b):
        alt, u, v, _, way, spd, rms, _, far, _ = m.groups()
        u, v, spd = float(u), float(v), float(spd)
        # The table says the wind twice; both have to agree.
        if abs(np.hypot(u, v) / 0.514444 - spd) > 1.6:
            continue
        rows.append((float(alt) * 30.48, u, v, float(rms) * 0.514444, float(far) * 1.852))
    return lat / 1000, lon / 1000, ft * 0.3048, rows


def one(a):
    folder, day = a
    o = f"{folder}/{day}.parquet"
    s = time.time()
    with ThreadPoolExecutor(32) as ex:
        fs = [x for y in ex.map(lambda r: files(r, day), RADARS) for x in y]

        def read(f):
            r = get(BUCKET + f[3])
            try:
                return parse(r.content) if r else None
            except struct.error:
                return None

        got = list(ex.map(read, fs))
    rows = [(f[0], f[2], f[1], g[0], g[1], g[2], *r) for f, g in zip(fs, got) if g for r in g[3]]
    q = pd.DataFrame(rows, columns=["radar", "scan", "up", "lat", "lon", "ground", "h", "u", "v", "err", "far"])
    q["h"] -= q.ground
    q = q.astype({c: np.float32 for c in ("lat", "lon", "ground", "h", "u", "v", "err", "far")})
    q.to_parquet(o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    empty = sum(1 for g in got if not g or not g[3])
    return day, len(fs), "files", empty, "empty", q.radar.nunique(), "radars", round(time.time() - s), "s"


if __name__ == "__main__":
    folder = sys.argv[1]
    os.makedirs(folder, exist_ok=True)
    ds = [d for d in D.allowed(open(sys.argv[2]).read().split()) if not os.path.exists(f"{folder}/{d}.parquet")]
    with get_context("spawn").Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 2) as p:
        for k, r in enumerate(p.imap_unordered(one, [(folder, d) for d in ds])):
            print(k + 1, "/", len(ds), *r, flush=True)
