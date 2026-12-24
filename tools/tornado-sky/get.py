"""
The satellite's lightning and cloud tops of a day (11 UTC to 13 UTC the next day), small enough to keep:

  python get.py <folder> <list of days> [processes]

<day>.glm.parquet  every flash over the lower 48 (GOES-East): begin, place, area (km²), energy (fJ), and when its file was there
<day>.files.parquet  every lightning file: begin, when it was there
<day>.abi.npz  cloud pictures of channel 13, every 5 minutes, in half kelvins from 170 K, 0 where warmer than 263 K or missing; begin, when there
Originals are not kept.
"""
import datetime as dt
import io
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed, ProcessPoolExecutor
from multiprocessing import get_context

import h5py
import numpy as np
import pandas as pd
import requests
import zstandard

UTC = dt.timezone.utc
EAST19 = dt.datetime(2025, 4, 7, 15, tzinfo=UTC).timestamp()  # GOES-19 is GOES-East from then on
HERE = os.path.dirname(os.path.abspath(__file__))
L = threading.local()
SLOW = {"glm": 30, "abi": 25}  # seconds from the creation time to the upload (90% mark), only where that is lost
ROWS, COLS = 1500, 2500


def get(url, **kw):
    if not hasattr(L, "s"):
        L.s = requests.Session()
    for k in range(6):
        try:
            r = L.s.get(url, timeout=60, **kw)
            if r.status_code == 200:
                return r
            if r.status_code == 404:
                return None
        except requests.RequestException:
            pass
        time.sleep(2**k)
    raise RuntimeError(url)


def stamp(name, c):
    m = re.search(rf"_{c}(\d{{4}})(\d{{3}})(\d{{2}})(\d{{2}})(\d{{2}})(\d)", name)
    y, j, h, mi, s, f = map(int, m.groups())
    return dt.datetime(y, 1, 1, h, mi, s, tzinfo=UTC).timestamp() + (j - 1) * 86400 + f / 10


def listing(kind, hour):
    """[(begin, when there, whether the upload time is real, url)] of one hour."""
    w = dt.datetime.fromtimestamp(hour, UTC)
    sat = 19 if hour >= EAST19 - 3599 else 16
    b = f"https://noaa-goes{sat}.s3.amazonaws.com/"
    p = {"glm": f"GLM-L2-LCFA/{w:%Y/%j/%H}/", "abi": f"ABI-L2-CMIPC/{w:%Y/%j/%H}/OR_ABI-L2-CMIPC-M6C13_"}[kind]
    x = get(b, params={"list-type": 2, "prefix": p}).text
    out = {}
    for k, u in re.findall(r"<Key>([^<]*)</Key><LastModified>([^<]*)<", x):
        t, c = stamp(k, "s"), stamp(k, "c")
        up = dt.datetime.fromisoformat(u.replace("Z", "+00:00")).timestamp()
        real = c - 1 <= up < c + 86400  # late files count from when they came; only much later ones are copies
        q = (t, up if real else c + SLOW[kind], real, b + k)
        out[t] = min(out.get(t, q), q)  # a few are there twice
    return list(out.values())


def values(v, k=slice(None)):
    """A packed variable as numbers, NaN where filled. (GOES packs unsigned numbers as signed ones and says so.)"""
    x, a = v[:], v.attrs
    fill = a["_FillValue"] if "_FillValue" in a else None
    gone = x == fill if fill is not None else np.zeros(x.shape, bool)
    if str(np.asarray(a.get("_Unsigned", b"false")).astype(str)).strip("[]'") == "true":
        x = x.view(x.dtype.str.replace("i", "u"))
    out = x[k].astype(np.float64) * np.ravel(a.get("scale_factor", 1.0))[0] + np.ravel(a.get("add_offset", 0.0))[0]
    out[gone[k]] = np.nan
    return out


def flashes(raw, up):
    with h5py.File(io.BytesIO(raw), "r") as d:
        la, lo = d["flash_lat"][:], d["flash_lon"][:]
        if not len(la):
            return None
        o = d["flash_time_offset_of_first_event"]
        base = dt.datetime.strptime(np.asarray(o.attrs["units"]).astype(str).item()[14:33], "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC).timestamp()
        k = (la > 23) & (la < 51) & (lo > -127) & (lo < -64)
        return np.stack([base + values(o, k), la[k], lo[k], values(d["flash_area"], k) / 1e6, values(d["flash_energy"], k) * 1e15, np.full(k.sum(), up)])


def cloud(raw):
    with h5py.File(io.BytesIO(raw), "r") as d:
        if d["CMI"].shape != (ROWS, COLS):
            raise ValueError(f"shape {d['CMI'].shape}")
        t = values(d["CMI"])
        return np.where(t < 263, np.clip(np.rint((t - 170) * 2), 1, 255), 0).astype(np.uint8), (float(values(d["x"])[0]), float(values(d["y"])[0]))


def one(a):
    folder, day = a
    o = f"{folder}/{day}"
    if os.path.exists(o + ".abi.npz"):
        return day, "there"
    s = time.time()
    b = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
    bad, z = 0, zstandard.ZstdCompressor(level=3)
    with ThreadPoolExecutor(10) as net:
        hours = [b - 5400 // 3600 * 3600 - 3600 + 3600 * k for k in range(28)]
        fs = {k: sorted(x for h in net.map(lambda h: listing(k, h), hours) for x in h) for k in ("glm", "abi")}
        parts, there = [], []
        for i in range(0, len(fs["glm"]), 200):
            for f, r in zip(fs["glm"][i : i + 200], net.map(lambda f: get(f[3]), fs["glm"][i : i + 200])):
                try:
                    x = flashes(r.content, f[1])
                except Exception:
                    bad += 1
                    continue
                there.append(f[:3])
                if x is not None:
                    parts.append(x)
        x = np.concatenate(parts, 1)
        q = pd.DataFrame({"t": x[0], "lat": x[1].astype("f4"), "lon": x[2].astype("f4"), "area": x[3].astype("f4"), "fj": x[4].astype("f4"), "ready": x[5]}).sort_values("t")
        pics, when, badc, corner = [], [], 0, None
        for i in range(0, len(fs["abi"]), 24):
            for f, r in zip(fs["abi"][i : i + 24], net.map(lambda f: get(f[3]), fs["abi"][i : i + 24])):
                try:
                    p, corner = cloud(r.content)
                except Exception:
                    badc += 1
                    continue
                pics.append(z.compress(p.tobytes()))
                when.append(f[:3])
    q.to_parquet(o + ".glm.parquet", compression="zstd")
    pd.DataFrame(there, columns=["t", "ready", "real"]).to_parquet(o + ".files.parquet")
    with open(o + ".part", "wb") as h:
        np.savez(h, pics=np.frombuffer(b"".join(pics), np.uint8), size=[len(p) for p in pics], when=np.array(when, float), corner=corner)
    os.rename(o + ".part", o + ".abi.npz")
    return day, len(there), "lightning files,", bad, "unreadable,", len(q), "flashes,", len(pics), "pictures,", badc, "unreadable", round(time.time() - s), "s"


if __name__ == "__main__":
    folder, days = sys.argv[1], open(sys.argv[2]).read().split()
    os.makedirs(folder, exist_ok=True)
    root = os.path.join(HERE, "../tornado-early/closed-days.txt"), os.path.join(HERE, "../tornado-proof/compare-days.txt")
    never = {d for f in root for d in open(f).read().split()}
    free = set(open(os.path.join(HERE, "../tornado-proof/free-days.txt")).read().split())
    days = [d for d in days if d not in never and d in free]
    with ProcessPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 4, mp_context=get_context("spawn")) as p:
        for f in as_completed([p.submit(one, (folder, d)) for d in days]):
            print(*f.result(), flush=True)
