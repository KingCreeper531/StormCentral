"""
Storms, half hours, people and reports, one table a year.   python table.py <folder> <year>…

<folder>/table-<year>.parquet: a row per half hour of a storm (PLAN.md). <folder>/lost-<year>.parquet: reports without a listed storm.
"""
import datetime as dt
import glob
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as csv
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = ["time", "lon", "lat", "radar", "id", "nm", "azimuth", "sevprob", "prob", "size"]
KM, NEAR, LATE, HALF = 111.195, 10.0, 600, 1800
R = pd.read_json(f"{HERE}/radars.json", orient="index")
xyz = lambda lat, lon: 6371 * np.c_[np.cos(np.radians(lat)) * np.cos(np.radians(lon)), np.cos(np.radians(lat)) * np.sin(np.radians(lon)), np.sin(np.radians(lat))]


def reports(folder):
    s = pd.read_csv(f"{folder}/spc/1955-2025_hail.csv", low_memory=False)
    s = s[(s.yr >= 2015)]
    t = (pd.to_datetime(s.date + " " + s.time) + pd.Timedelta(hours=6) - pd.Timestamp(0)).dt.total_seconds()
    out = [pd.DataFrame(dict(t=t, lat=s.slat, lon=s.slon, size=s.mag, src="yearly"))]
    for f in sorted(glob.glob(f"{folder}/lsr/*.csv")):
        q = pd.read_csv(f, low_memory=False, on_bad_lines="skip", dtype=str)
        q = q[q.TYPECODE == "H"]
        out.append(pd.DataFrame(dict(t=(pd.to_datetime(q.VALID, format="%Y%m%d%H%M") - pd.Timestamp(0)).dt.total_seconds(), lat=q.LAT.astype(float), lon=q.LON.astype(float), size=pd.to_numeric(q.MAG, errors="coerce"), src="local")))
    r = pd.concat(out).dropna()
    r = r[(r["size"] > 0) & (r["size"] < 9) & r.lat.between(24, 50) & r.lon.between(-125, -66)]
    return r.sort_values("t").reset_index(drop=True)


def cells(folder, year):
    """The year's cells at the radar nearest to them."""
    out = []
    keep = pa.array(sorted(R.index))
    for b in csv.open_csv(f"{folder}/swdi/hail-{year}.csv.gz", csv.ReadOptions(column_names=NAMES, skip_rows=3, block_size=1 << 25), csv.ParseOptions(invalid_row_handler=lambda r: "skip"), csv.ConvertOptions(column_types={"time": pa.string(), "id": pa.string(), "size": pa.float32(), "nm": pa.float32(), "lat": pa.float64(), "lon": pa.float64()}, include_columns=["time", "lon", "lat", "radar", "id", "nm", "size"])):
        t = pa.Table.from_batches([b])
        t = t.filter(pc.and_(pc.is_in(t["radar"], value_set=keep), pc.and_(pc.less_equal(t["nm"], 108.0), pc.greater_equal(t["nm"], 5.4))))
        q = t.to_pandas()
        if not len(q):
            continue
        _, i = TREE.query(xyz(q.lat.to_numpy(), q.lon.to_numpy()), workers=1)
        q = q[R.index.to_numpy()[i] == q.radar.to_numpy()]
        out.append(q)
    q = pd.concat(out, ignore_index=True)
    q["t"] = (pd.to_datetime(q.time, format="%Y%m%d%H%M%S") - pd.Timestamp(0)).dt.total_seconds()
    q["km"] = q.nm * 1.852
    return q.drop(columns=["time", "nm"]).drop_duplicates(["radar", "id", "t"])


TREE = cKDTree(xyz(R.lat.to_numpy(), R.lon.to_numpy()))


def sun(t, lat, lon):
    """Height of the sun in degrees, good to about one."""
    d = t / 86400 - 10957.5
    g, q = np.radians(357.529 + 0.98560028 * d), 280.459 + 0.98564736 * d
    l = np.radians(q + 1.915 * np.sin(g) + 0.020 * np.sin(2 * g))
    e = np.radians(23.439)
    ra, dec = np.arctan2(np.cos(e) * np.sin(l), np.cos(l)), np.arcsin(np.sin(e) * np.sin(l))
    h = np.radians((18.697374558 + 24.06570982441908 * d) * 15 + lon) - ra
    a = np.radians(lat)
    return np.degrees(np.arcsin(np.sin(a) * np.sin(dec) + np.cos(a) * np.cos(dec) * np.cos(h)))


def day(a):
    d, c, r, begin = a
    c = c.sort_values(["radar", "id", "t"], kind="stable").reset_index(drop=True)
    la, lo, t = c.lat.to_numpy(), c.lon.to_numpy(), c.t.to_numpy()
    same = (c.radar == c.radar.shift()).to_numpy() & (c.id == c.id.shift()).to_numpy()
    jump = np.hypot(np.diff(la, prepend=la[0]) * KM, np.diff(lo, prepend=lo[0]) * KM * np.cos(np.radians(la)))
    new = ~same | (np.diff(t, prepend=t[0]) > 900) | (jump > 15)
    k = np.cumsum(new) - 1
    start = np.flatnonzero(new)
    end = np.r_[start[1:], len(c)]
    c["storm"], c["half"] = k, ((t - t[start][k]) // HALF).astype(int)
    # Reports to storms: the place at the report's time, 5 and 10 minutes before; after the last scan the storm moves on.
    t0, t1 = t[start], t[end - 1]
    rows, lost = [], []
    mla, mlo = np.minimum.reduceat(la, start) - 0.6, np.minimum.reduceat(lo, start) - 0.8
    xla, xlo = np.maximum.reduceat(la, start) + 0.6, np.maximum.reduceat(lo, start) + 0.8

    def place(s, at):
        i = slice(start[s], end[s])
        T, A, O = t[i], la[i], lo[i]
        if at <= T[-1] or len(T) < 2:
            return np.interp(at, T, A), np.interp(at, T, O)
        n = max(0, len(T) - 4)  # moved on as over its last scans
        w = (at - T[-1]) / (T[-1] - T[n])
        return A[-1] + w * (A[-1] - A[n]), O[-1] + w * (O[-1] - O[n])

    size = c["size"].to_numpy()
    for q in r.itertuples():
        s = np.flatnonzero((t0 <= q.t + 1) & (t1 >= q.t - 2 * LATE) & (mla <= q.lat) & (xla >= q.lat) & (mlo <= q.lon) & (xlo >= q.lon))
        best, big = (99.0, -1), 0.0
        for j in s:
            m = 99.0
            for back in (0, 300, 600):
                at = q.t - back
                if t0[j] <= at <= t1[j] + LATE:
                    a_, o_ = place(j, at)
                    m = min(m, float(np.hypot((a_ - q.lat) * KM, (o_ - q.lon) * KM * np.cos(np.radians(q.lat)))))
            if m < best[0]:
                best = (m, j)
        if best[0] > NEAR:
            lost.append((d, q.t, q.lat, q.lon, q.size, len(s)))
            continue
        j = best[1]
        w = (t >= q.t - 1200) & (t <= q.t) & (k != j) & (np.abs(la - q.lat) < 0.3) & (np.abs(lo - q.lon) < 0.4)
        if w.any():
            f = np.hypot((la[w] - q.lat) * KM, (lo[w] - q.lon) * KM * np.cos(np.radians(q.lat))) <= 25
            big = float(size[w][f].max()) if f.any() else 0.0
        rows.append((j, int((min(q.t, t1[j]) - t0[j]) // HALF), q.size, round(q.lat, 2), round(q.lon, 2), big, best[0]))
    g = c.groupby(["storm", "half"])
    o = g.agg(radar=("radar", "first"), t=("t", "min"), lat=("lat", "mean"), lon=("lon", "mean"), km=("km", "mean"), size=("size", "max"), scans=("t", "size")).reset_index()
    # People within 10 km of the way.
    p = xyz(la, lo)
    near = PEOPLE[0].query_ball_point(p, NEAR)
    n = np.empty(len(o))
    for i, w in enumerate(g.indices.values()):
        u = np.unique(np.concatenate([near[z] for z in w])) if len(w) else []
        n[i] = PEOPLE[1][np.asarray(u, int)].sum() if len(u) else 0
    o["people"] = n
    o["sun"] = sun(o.t.to_numpy(), o.lat.to_numpy(), o.lon.to_numpy())
    if rows:
        q = pd.DataFrame(rows, columns=["storm", "half", "ground", "rla", "rlo", "beside", "far"]).sort_values("ground", ascending=False, kind="stable")
        z = q.groupby(["storm", "half"])
        o = o.merge(z.agg(ground=("ground", "first"), beside=("beside", "first"), far=("far", "first")).reset_index(), on=["storm", "half"], how="left")
        o = o.merge(q.drop_duplicates(["storm", "half", "rla", "rlo"]).groupby(["storm", "half"]).size().rename("places").reset_index(), on=["storm", "half"], how="left")
    else:
        o = o.assign(ground=np.nan, beside=np.nan, far=np.nan, places=np.nan)
    o = o[(o.t >= begin) & (o.t < begin + 86400)].assign(day=d)
    return o, pd.DataFrame(lost, columns=["day", "t", "lat", "lon", "size", "storms near"])


def people(folder):
    p = pd.read_csv(f"{folder}/people.txt", encoding="utf-8-sig")
    return cKDTree(xyz(p.LATITUDE.to_numpy(float), p.LONGITUDE.to_numpy(float))), p.POPULATION.to_numpy(float)


def year(folder, y, days):
    c, r = cells(folder, y), reports(folder)
    jobs = []
    c = c.sort_values("t", kind="stable").reset_index(drop=True)
    for d in days:
        b = (pd.Timestamp(d) - pd.Timestamp(0)).total_seconds() + 43200
        i, j = np.searchsorted(c.t, [b - 3600, b + 86400 + 3600])
        m, n = np.searchsorted(r.t, [b, b + 86400])
        if j > i:
            jobs.append((d, c.iloc[i:j], r.iloc[m:n], b))
        elif n > m:
            print(d, "no cells but", n - m, "reports")
    with Pool(4) as p:
        got = p.map(day, jobs, chunksize=4)
    o = pd.concat([g[0] for g in got], ignore_index=True)
    o.to_parquet(f"{folder}/table-{y}.parquet")
    pd.concat([g[1] for g in got], ignore_index=True).to_parquet(f"{folder}/lost-{y}.parquet")
    print(y, len(days), "days,", len(c), "cells,", len(o), "half hours,", int(o.ground.notna().sum()), "with a report", flush=True)


if __name__ == "__main__":
    folder, *ys = sys.argv[1:]
    PEOPLE = people(folder)
    days = open(f"{HERE}/days-first.txt").read().split() + open(f"{HERE}/days-second.txt").read().split()
    for y in ys:
        # December 31 runs into the next year's file; that day is left out.
        year(folder, y, sorted(d for d in days if d[:4] == y and d[5:] != "12-31"))
