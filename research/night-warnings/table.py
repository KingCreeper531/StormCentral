"""
Each tornado with its part of the day, its warnings and what radar's list had.   python table.py <folder>   ->  <folder>/tornadoes.parquet
"""
import json
import os
import sys
import zipfile
from multiprocessing import Pool

import numpy as np
import pandas as pd
import shapefile
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import shape

HERE = os.path.dirname(os.path.abspath(__file__))
R = pd.DataFrame(json.load(open(f"{HERE}/radars.json"))).T
R = R[R.lat.between(24, 50) & R.lon.between(-125, -66)]
xyz = lambda lat, lon: 6371 * np.c_[np.cos(np.radians(lat)) * np.cos(np.radians(lon)), np.cos(np.radians(lat)) * np.sin(np.radians(lon)), np.sin(np.radians(lat))]
sec = lambda s, f=None: ((pd.to_datetime(s, format=f) - pd.Timestamp(0)).dt.total_seconds()).to_numpy()


def height(t, lat, lon):
    """Height of the sun, degrees."""
    d = np.asarray(t, float) / 86400 - 10957.5
    g, q = np.radians(357.529 + 0.98560028 * d), 280.459 + 0.98564736 * d
    l = np.radians(q + 1.915 * np.sin(g) + 0.020 * np.sin(2 * g))
    e = np.radians(23.439)
    ra, dec = np.arctan2(np.cos(e) * np.sin(l), np.cos(l)), np.arcsin(np.sin(e) * np.sin(l))
    h = np.radians((18.697374558 + 24.06570982441908 * d) * 15 + lon) - ra
    return np.degrees(np.arcsin(np.sin(np.radians(lat)) * np.sin(dec) + np.cos(np.radians(lat)) * np.cos(dec) * np.cos(h)))


def part(t, lat, lon):
    """day, evening, late, after (midnight); sunset at -0.833 degrees."""
    w = t + np.arange(-1080, 1081) * 60.0
    up = height(w, lat, lon) > -0.833
    set_, rise = w[1:][up[:-1] & ~up[1:]], w[1:][~up[:-1] & up[1:]]
    if (np.abs(set_ - t) <= 7200).any():
        return "evening"
    if up[1080]:
        return "day"
    a, b = set_[set_ <= t].max(), rise[rise > t].min()
    return "late" if t < (a + b) / 2 else "after"


def tornadoes(folder, days):
    a = pd.read_csv(f"{folder}/tornadoes.csv", low_memory=False)
    a = a[(a.yr >= 2008) & a.tz.isin([3, 9]) & a.slat.between(24, 50) & a.slon.between(-125, -66)].copy()
    a["t"] = sec(a.date + " " + a.time) + np.where(a.tz == 3, 6 * 3600, 0)
    a["day"] = pd.to_datetime(a.t - 43200, unit="s").dt.strftime("%Y-%m-%d")  # 12 to 12 UTC, named after the day it begins on
    a = a[a.day.isin(days)].drop_duplicates(["t", "slat", "slon", "mag"])
    return a.assign(part=[part(*x) for x in zip(a.t, a.slat, a.slon)]).rename(columns={"slat": "lat", "slon": "lon", "mag": "ef", "fat": "deaths"})[["t", "day", "lat", "lon", "ef", "deaths", "inj", "len", "wid", "st", "part"]].reset_index(drop=True)


def close(times, t, hours):
    """Which of these times lie within some hours of a kept tornado (t sorted)."""
    i = np.searchsorted(t, times)
    return np.minimum(np.abs(times - t[np.maximum(i - 1, 0)]), np.abs(times - t[np.minimum(i, len(t) - 1)])) <= hours * 3600


def outlines(folder, year, kept):
    """All outlines of tornado warnings of a year: event, from, to, outline."""
    out = []
    for z in (f"{folder}/sbw/{year}a.zip", f"{folder}/sbw/{year}b.zip"):
        f = zipfile.ZipFile(z)
        n = next(x for x in f.namelist() if x.endswith(".shp"))[:-4]
        r = shapefile.Reader(shp=f.open(n + ".shp"), dbf=f.open(n + ".dbf"), shx=f.open(n + ".shx"), encoding="latin1")
        i = {x[0]: k for k, x in enumerate(r.fields[1:])}
        for k, q in enumerate(r.iterRecords()):
            if q[i["PHENOM"]] == "TO" and q[i["SIG"]] == "W" and q[i["GTYPE"]] == "P":
                out.append((f"{q[i['WFO']]}{q[i['ETN']]}/{q[i['INIT_ISS']]}", q[i["POLY_BEG"]], q[i["POLY_END"]], q[i["STATUS"]], shape(r.shape(k).__geo_interface__)))
    o = pd.DataFrame(out, columns=["event", "a", "b", "status", "g"])
    o = o[~o.status.isin(["CAN", "EXP"])]
    o["a"], o["b"] = sec(o.a.astype(str), "%Y%m%d%H%M"), sec(o.b.astype(str), "%Y%m%d%H%M")
    return o[(o.b > o.a) & close(o.a.to_numpy(), kept, 7)].reset_index(drop=True)


def covered(o, t, lat, lon, km=0.0, join=False):
    """When the warnings that hold at t over the place first covered it: seconds before t, or None. `join`: through warnings that follow without a gap."""
    p = shapely.Point(lon, lat)
    w = o[(o.a <= t + 3600) & (o.b >= t - 6 * 3600)]
    if km:
        s = np.cos(np.radians(lat))
        g = shapely.affinity.scale(p.buffer(km / 111.195, 16), 1 / s, 1, origin=p)
        w = w[shapely.intersects(w.g.to_numpy(), g)]
    else:
        w = w[shapely.intersects(w.g.to_numpy(), p)]
    now = w[(w.a <= t) & (w.b >= t)]
    if not len(now):
        return None, (float(w.a[w.a > t].min() - t) if (w.a > t).any() else None)
    start = now.a.min()
    same = w if join else w[w.event.isin(now.event)]
    while True:  # an outline that ended as the next began
        k = same if join else same[same.event.isin(now[now.a <= t].event)]
        e = k[(k.a < start) & (k.b >= start - 60)]
        if not len(e):
            return float(t - start), None
        start = e.a.min()


def warned(a):
    folder, y, q = a
    o = outlines(folder, y, np.sort(q.t.to_numpy()))
    rows, off = [], np.random.default_rng(y).integers(-5, 6, len(q)) * 60.0  # the record's times are often off
    for n, x in enumerate(q.itertuples()):
        r = [x.Index]
        for how in (dict(), dict(km=2.0), dict(join=True)):
            r += list(covered(o, x.t, x.lat, x.lon, **how))
        rows.append(r + [covered(o, x.t + off[n], x.lat, x.lon)[0]])
    out = pd.DataFrame(rows, columns=["i", "lead", "late", "lead2", "late2", "lead_join", "_", "lead_off"]).drop(columns="_").set_index("i")
    return out.astype(float)


def marks(folder, y, kept):
    out = []
    for k, col in (("mda", 5), ("tvs", 5)):
        c = pd.read_csv(f"{folder}/swdi/{k}-{y}.csv.gz", skiprows=3, header=None, usecols=[0, 1, 2, 3, col], on_bad_lines="skip", dtype=str, engine="c")
        c.columns = ["t", "lon", "lat", "radar", "kind"]
        rank = 9 if k == "tvs" else pd.to_numeric(c.kind.str.extract(r"(\d+)")[0], errors="coerce").fillna(0)
        out.append(pd.DataFrame(dict(t=pd.to_datetime(c.t, format="%Y%m%d%H%M%S", errors="coerce"), lon=pd.to_numeric(c.lon, errors="coerce"), lat=pd.to_numeric(c.lat, errors="coerce"), radar=c.radar, rank=rank, tvs=k == "tvs")))
    c = pd.concat(out).dropna()
    c["t"] = (c.t - pd.Timestamp(0)).dt.total_seconds()
    return c[close(c.t.to_numpy(), kept, 3.1)].sort_values("t").reset_index(drop=True)


def seen(a):
    folder, y, q = a
    c = marks(folder, y, np.sort(q.t.to_numpy()))
    # The nearest radar of those that had any mark near a kept tornado that year (one was moved, some came later).
    r = R[R.index.isin(c.radar.unique())]
    km, near = cKDTree(xyz(r.lat.to_numpy(float), r.lon.to_numpy(float))).query(xyz(q.lat.to_numpy(), q.lon.to_numpy()))
    t, la, lo, k, v, radar = c.t.to_numpy(), c.lat.to_numpy(), c.lon.to_numpy(), c["rank"].to_numpy(), c.tvs.to_numpy(), c.radar.to_numpy()
    rows = []
    for x, d0, n0 in zip(q.itertuples(), km, near):
        i, j = np.searchsorted(t, [x.t - 10800, x.t + 10801])
        alive = bool((radar[i:j] == r.index[n0]).any())
        i, j = np.searchsorted(t, [x.t - 900, x.t + 1])
        d = np.hypot((la[i:j] - x.lat) * 111.195, (lo[i:j] - x.lon) * 111.195 * np.cos(np.radians(x.lat))) <= 10
        # The same 40 km beside it, in four directions: what lies there anyway.
        beside = [bool(((np.hypot((la[i:j] - x.lat) * 111.195 - 40 * v, (lo[i:j] - x.lon) * 111.195 * np.cos(np.radians(x.lat)) - 40 * u) <= 10) & (k[i:j] >= 5)).any()) for u, v in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        rows.append((x.Index, d0, r.index[n0], alive, bool((k[i:j][d] >= 5).any()), bool(v[i:j][d].any()), *beside))
    return pd.DataFrame(rows, columns=["i", "km", "near", "alive", "noticed", "tvs", "e", "w", "n", "s"]).set_index("i")


if __name__ == "__main__":
    folder, half = sys.argv[1:]
    a = tornadoes(folder, set(open(f"{HERE}/days-{half}.txt").read().split()))
    jobs = [(folder, y, q) for y, q in a.groupby(pd.to_datetime(a.t, unit="s").dt.year)]
    with Pool(4) as p:
        w = p.map(warned, jobs, chunksize=1)
    with Pool(2) as p:
        s = p.map(seen, jobs, chunksize=1)
    a = a.join(pd.concat(w)).join(pd.concat(s))
    a.to_parquet(f"{folder}/tornadoes-{half}.parquet")
    print(half, len(a), "tornadoes")
