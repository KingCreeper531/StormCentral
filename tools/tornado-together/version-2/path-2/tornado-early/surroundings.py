"""
The air around each place, from NOAA's hourly model (HRRR): instability, shear, helicity, moisture, and the model's own storms.

  python surroundings.py <tables> <folder> <list of days> [processes]

One parquet a day, row for row with the table of places.py. Each hour's run is used once its 2-hour forecast was uploaded
(about 57 minutes after the run's hour), until the next one is: that forecast is for a time up to an hour ahead of the place.
Per place: the value there, the mean and the highest within about 40 km.
"""
import bisect
import datetime as dt
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context

import cv2
import eccodes as ec
import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import grids

BUCKET = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"
UTC = dt.timezone.utc
LATE = 60 * 60  # an upload more than a day after the run is a later copy: then the usual slow end after the run's hour
cv2.setNumThreads(1)
WANT = {
    "mlcape": ("CAPE", "90-0 mb"), "mlcin": ("CIN", "90-0 mb"), "cape3": ("CAPE", "0-3000 m"), "sbcape": ("CAPE", "surface"), "mucape": ("CAPE", "255-0 mb"),
    "srh3": ("HLCY", "3000-0 m"), "srh1": ("HLCY", "1000-0 m"), "u1": ("VUCSH", "0-1000"), "v1": ("VVCSH", "0-1000"), "u6": ("VUCSH", "0-6000"), "v6": ("VVCSH", "0-6000"),
    "us": ("USTM", ""), "vs": ("VSTM", ""), "t2": ("TMP", "2 m"), "td2": ("DPT", "2 m"), "pwat": ("PWAT", ""), "u10": ("UGRD", "10 m"), "v10": ("VGRD", "10 m"),
    "uh25": ("MXUPHL", "5000-2000"), "uh02": ("MXUPHL", "2000-0"), "refc": ("REFC", ""),
}  # fmt: skip
NX, NY = 1799, 1059


def where(lat, lon):
    """Column and row on HRRR's grid (Lambert, 3 km)."""
    r, n, lon0 = 6371229.0, np.sin(np.radians(38.5)), 262.5
    f = np.cos(np.radians(38.5)) * np.tan(np.pi / 4 + np.radians(38.5) / 2) ** n / n
    rho = lambda a: r * f / np.tan(np.pi / 4 + np.radians(a) / 2) ** n
    xy = lambda a, o: (rho(a) * np.sin(n * np.radians(o - lon0)), -rho(a) * np.cos(n * np.radians(o - lon0)))
    x0, y0 = xy(21.138123, 237.280472)
    x, y = xy(np.asarray(lat), np.asarray(lon) % 360)
    return (x - x0) / 3000, (y - y0) / 3000


def run_files(day):
    """[(when it could be used, run, key)] for every run that could matter."""
    b = dt.datetime.fromisoformat(day + "T12:00+00:00")
    runs = [b + dt.timedelta(hours=h) for h in range(-4, 25)]

    def one(r):
        k = f"hrrr.{r:%Y%m%d}/conus/hrrr.t{r:%H}z.wrfsfcf02.grib2"
        q = grids.get(f"{BUCKET}/", params={"list-type": 2, "prefix": k}).text
        m = grids.re.search(r"<Key>" + grids.re.escape(k) + r"</Key><LastModified>([^<]*)", q)
        if not m:
            return None
        up, t = dt.datetime.fromisoformat(m[1].replace("Z", "+00:00")).timestamp(), r.timestamp()
        return (up if t < up < t + 86400 else t + LATE), t, k

    with ThreadPoolExecutor(8) as ex:
        return sorted(x for x in ex.map(one, runs) if x)


def fields(key):
    ix = [x.split(":") for x in grids.get(f"{BUCKET}/{key}.idx").text.strip().split("\n")]

    def one(name):
        n, level = WANT[name]
        i = next((i for i, r in enumerate(ix) if r[3] == n and r[4].startswith(level)), None)
        if i is None:
            return name, None
        end = str(int(ix[i + 1][1]) - 1) if i + 1 < len(ix) else ""
        for _ in range(3):
            r = grids.S.get(f"{BUCKET}/{key}", headers={"Range": f"bytes={ix[i][1]}-{end}"}, timeout=60)
            if r.status_code == 206 and r.content[-4:] == b"7777":
                return name, r.content
        raise RuntimeError(f"{key} {name}")

    with ThreadPoolExecutor(6) as ex:
        raw = dict(ex.map(one, WANT))
    out = {}
    for name, q in raw.items():
        if q is None:
            continue
        h = ec.codes_new_from_message(q)
        v = ec.codes_get_values(h).astype(np.float32).reshape(NY, NX)
        ec.codes_release(h)
        out[name] = np.where(v > 9e3, np.nan, v) if name not in ("mlcape", "sbcape", "mucape") else v
    # Longer products: storms need several of these at once.
    out["sh1"], out["sh6"] = np.hypot(out.pop("u1"), out.pop("v1")), np.hypot(out.pop("u6"), out.pop("v6"))
    out["lcl"] = 125 * np.maximum(out["t2"] - out["td2"], 0)
    pos = lambda x, a, b: np.clip(x, 0, None) if a is None else np.clip(x, a, b)
    out["stp"] = pos(out["mlcape"], None, 0) / 1500 * np.clip((2000 - out["lcl"]) / 1000, 0, 1) * pos(out["srh1"], None, 0) / 150 * np.where(out["sh6"] < 12.5, 0, np.clip(out["sh6"] / 20, 0, 1.5)) * np.clip((200 + out["mlcin"]) / 150, 0, 1)
    out["ehi"] = pos(out["mlcape"], None, 0) * pos(out["srh1"], None, 0) / 160000
    return out


ROUND = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (27, 27))
SPREAD = ("mlcape", "cape3", "mucape", "srh1", "srh3", "sh1", "sh6", "stp", "ehi", "uh25", "uh02", "refc", "td2")


def at(f, lat, lon):
    x, y = where(lat, lon)
    i, j = np.clip(np.rint(y).astype(int), 0, NY - 1), np.clip(np.rint(x).astype(int), 0, NX - 1)
    out = {}
    for n, v in f.items():
        v = np.nan_to_num(v)
        out["e_" + n] = cv2.blur(v, (5, 5))[i, j]
        if n in SPREAD:
            out[f"e_{n}_avg"], out[f"e_{n}_top"] = cv2.blur(v, (27, 27))[i, j], cv2.dilate(v, ROUND)[i, j]
    return out


def one(a):
    tables, folder, day = a
    o = f"{folder}/{day}.parquet"
    if os.path.exists(o):
        return day, "there"
    t = pq.read_table(f"{tables}/{day}.parquet", columns=["_seen", "_lat", "_lon", "_east", "_north", "_row"]).to_pandas()
    fs = run_files(day)
    # What was uploaded when the place could be seen (half a minute is for the calculation itself).
    which = np.array([bisect.bisect_right([x[0] for x in fs], s - 30) - 1 for s in t._seen], int)
    parts, old = [], 0
    for k in np.unique(which):
        g = t[which == k]
        age = g._seen.to_numpy() - fs[k][1] if k >= 0 else np.full(len(g), 9e9)
        if k < 0 or age.min() > 4 * 3600:
            parts.append(pd.DataFrame(index=g.index))
            old += len(g)
            continue
        q = pd.DataFrame(at(fields(fs[k][2]), g._lat.to_numpy(), g._lon.to_numpy()), index=g.index)
        q["_age"] = age / 3600
        # How the place moves against the storm motion the model's wind suggests, and the wind at the ground along that motion.
        u, v = g._east.to_numpy(), g._north.to_numpy()
        q["e_du"], q["e_dv"] = u - q.e_us, v - q.e_vs
        q["e_inflow"] = np.hypot(q.e_u10 - u, q.e_v10 - v)
        parts.append(q)
    q = pd.concat(parts).sort_index().astype(np.float32)
    q["_row"] = t._row
    q.to_parquet(o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, len(q), old, round(float(q._age.max()), 2)


if __name__ == "__main__":
    tables, folder, listed = sys.argv[1:4]
    os.makedirs(folder, exist_ok=True)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{tables}/{d}.parquet") and not os.path.exists(f"{folder}/{d}.parquet")]
    with get_context("spawn").Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 2, maxtasksperchild=20) as p:
        for k, r in enumerate(p.imap_unordered(one, [(tables, folder, d) for d in days])):
            print(k + 1, "/", len(days), *r, flush=True)
