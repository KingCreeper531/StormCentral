"""Runs the app's code (replay.mjs) on every moment and lays lightning, temperature and warnings beside it.  python replay.py <folder> <replay.mjs> choose|test
-> <folder>/said-<half>.pkl: one row for each place and moment at which the app says something; cells-<half>.pkl: the storms."""
import json
import os
import subprocess
import sys
import tempfile
from multiprocessing import Pool

import numpy as np
import pandas as pd

F, APP, HALF = sys.argv[1:4] if len(sys.argv) > 3 else ("", "", "")
KM, NEAR = 111.195, 16.1
PLACES, COMING, LATE = 20000, 4000, 3  # LATE: minutes until a scan is in Iowa State's list


def places():
    b = pd.read_csv(f"{F}/cenbg.txt", encoding="utf-8-sig")
    b = b[~b.STATEFP.isin([2, 15, 72])]
    r = np.random.default_rng(20261228)
    k = r.choice(len(b), PLACES, p=b.POPULATION / b.POPULATION.sum())
    return b[["LATITUDE", "LONGITUDE"]].to_numpy(float)[k]


def rows(day, t):
    """What the list has at t: of each radar its newest scan."""
    d = pd.concat([ATTR(x) for x in sorted({day, t.strftime("%Y-%m-%d")}) if os.path.exists(f"{F}/attr/{x}.csv.gz")]).drop_duplicates()
    d = d[(d.valid <= t - pd.Timedelta(minutes=LATE)) & (d.valid > t - pd.Timedelta(minutes=45))]
    return d[d.valid == d.groupby("nexrad").valid.transform("max")]


def ATTR(day):
    d = pd.read_csv(f"{F}/attr/{day}.csv.gz", dtype=dict(VALID=str), keep_default_na=False)
    d.columns = [c.lower() for c in d.columns]
    d["valid"] = pd.to_datetime(d.valid, format="%Y%m%d%H%M")
    return d.rename(columns=dict(maz_dbz_h="max_dbz_height"))


def app(d, t, p, coming):
    d = d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ"))
    with tempfile.TemporaryDirectory() as q:
        json.dump(dict(now=int((t - pd.Timestamp("1970-01-01")).total_seconds() * 1000), rows=d.to_dict("records"), places=np.asarray(p).tolist(), coming=coming), open(f"{q}/i", "w"), default=str)
        subprocess.run(["node", APP, f"{q}/i", f"{q}/o"], check=True)
        return json.load(open(f"{q}/o"))


def far(a, b, c, d):
    return KM * np.hypot(a - c, (b - d) * np.cos(np.radians((a + c) / 2)))


def ground(t, la, lo):
    """HRRR at these places: °F, thousands of feet of the freezing level above the ground"""
    import eccodes as e
    f, v = open(f"{F}/hrrr/{t.round('h'):%Y%m%d%H}.grib2", "rb"), []
    while (g := e.codes_grib_new_from_file(f)) is not None:
        if not v:
            glat, glon = e.codes_get_array(g, "latitudes"), e.codes_get_array(g, "longitudes") - 360
        v.append(e.codes_get_values(g))
        e.codes_release(g)
    from scipy.spatial import cKDTree
    xy = lambda a, b: np.column_stack([a * KM, b * KM * np.cos(np.radians(a))])
    k = cKDTree(np.column_stack([glat * KM, glon * KM * 0.78])).query(np.column_stack([la * KM, lo * KM * 0.78]))[1]
    return (v[0][k] - 273.15) * 1.8 + 32, np.where(v[1][k] > 9000, np.nan, np.maximum(v[1][k] - v[2][k], 0)) * 3.28084 / 1000


def lightning(t, la, lo, until):
    """nearest-in-time flags: any flash within 10 miles from 15 minutes before to `until` after; any in the 15 minutes before"""
    f = np.load(f"{F}/glm/{t:%Y%m%d%H%M}.npz")["f"]
    now, before = np.zeros(len(la), bool), np.zeros(len(la), bool)
    f = f[np.argsort(f[:, 0])]
    for i, (a, b, u) in enumerate(zip(la, lo, until)):
        s = f[np.searchsorted(f[:, 0], a - 0.15):np.searchsorted(f[:, 0], a + 0.15)]
        s = s[far(a, b, s[:, 0], s[:, 1]) <= NEAR]
        now[i], before[i] = (s[:, 2] <= u).any(), (s[:, 2] < 0).any()
    return now, before


def one(m):
    t = pd.Timestamp(m["t"])
    a = app(rows(m["day"], t), t, P, COMING)
    c = pd.DataFrame(a["cells"], columns=["lat", "lon", "dbz", "top", "vil", "poh", "posh", "hail", "meso", "tvs", "age", "range", "dbzh", "radar"])
    s = pd.DataFrame(a["said"], columns=["place", "what", "word", "cells", "eta"])
    for x, la, lo, u in ((c, c.lat, c.lon, np.full(len(c), 15.0)), (s, P[s.place.astype(int), 0], P[s.place.astype(int), 1], 15 + s.eta.astype(float))):
        la, lo = np.asarray(la, float), np.asarray(lo, float)
        x["lat"], x["lon"] = la, lo
        x["lit"], x["before"] = lightning(t, la, lo, np.asarray(u, float))
        x["temp"], x["zero"] = ground(t, la, lo) if len(x) else (np.zeros(0), np.zeros(0))
        x["t"], x["day"], x["named"] = m["t"], m["day"], m["named"]
        if (k := OTHER.get(m["t"])) is not None:
            x["fake"] = lightning(pd.Timestamp(k), la, lo, np.asarray(u, float))[0]
    return s, c


if __name__ == "__main__":
    P = places()
    M = [m for m in json.load(open(f"{F}/moments.json")) if m["half"] == HALF]
    # An hour that the satellites' archive lacks isn't an hour without lightning: 270 files belong to a moment
    full = lambda m: int(np.load(f"{F}/glm/{pd.Timestamp(m['t']):%Y%m%d%H%M}.npz")["files"]) >= 200
    lack = [m["t"] for m in M if not full(m)]
    print("left out, no lightning data:", lack)
    M = [m for m in M if m["t"] not in lack]
    OTHER = {}
    for m in M:
        o = [x["t"] for x in M if x["day"] == m["day"] and x["t"] != m["t"]]
        OTHER[m["t"]] = o[0] if o else None
    with Pool(4) as pool:
        r = pool.map(one, M, chunksize=2)
    for i, n in enumerate(("said", "cells")):
        d = pd.concat([x[i] for x in r], ignore_index=True)
        d.to_pickle(f"{F}/{n}-{HALF}.pkl")
        print(n, len(d), "rows of", len(M), "moments")
