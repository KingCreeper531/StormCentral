"""
Reports become storms, storms become sets of one day.

  python storms.py open|closed      → HAIL_WORK/storms-open.parquet (a row per storm) and way-open.parquet (its places)

A storm is a chain of hail reports that move with the storms of the hour. Giant: a report of 2 inches or more, T is the first
such report. Small: the largest report is 1 to 1.5 inches, T is the first of the largest; no report of 1.6 or more within
20 km of its way from 90 minutes before T to 90 after. Storms in between are left out.
"""
import glob
import json
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

from cells import spells
from where import HERE, RAW, WORK, check

NEXRAD = set(json.load(open(f"{HERE}/radars.json")))  # airport radars are in the list too, but have no dual polarization
GIANT, SMALL, GRAY = 2.0, (1.0, 1.5), 1.6
JOIN_KM, JOIN_MIN = 12, 45
CELL_KM = 12


def reports():
    s = pd.read_csv(f"{RAW}/spc/1955-2025_hail.csv", low_memory=False)
    s = s[s.yr >= 2014]
    t = (pd.to_datetime(s.date + " " + s.time) + pd.Timedelta(hours=6) - pd.Timestamp(0)).dt.total_seconds()
    a = pd.DataFrame(dict(t=t, lat=s.slat, lon=s.slon, mag=s.mag, src="spc"))
    L = []
    for f in sorted(glob.glob(f"{RAW}/lsr/*.csv")):
        q = pd.read_csv(f, low_memory=False, on_bad_lines="skip", dtype=str)
        q = q[q.TYPECODE == "H"]
        L.append(pd.DataFrame(dict(t=(pd.to_datetime(q.VALID, format="%Y%m%d%H%M") - pd.Timestamp(0)).dt.total_seconds(), lat=q.LAT.astype(float), lon=q.LON.astype(float), mag=pd.to_numeric(q.MAG, errors="coerce"), src="lsr")))
    for f in glob.glob(f"{RAW}/spc/StormEvents_2026.csv.gz"):  # NOAA's own records, from which the yearly file is made; to August so far
        q = pd.read_csv(f, low_memory=False)
        q = q[q.EVENT_TYPE == "Hail"]
        zone = q.CZ_TIMEZONE.str.extract(r"(-?\d+)$")[0].astype(float)
        t = pd.to_datetime(q.BEGIN_DATE_TIME, format="%d-%b-%y %H:%M:%S") - pd.to_timedelta(zone, unit="h")
        L.append(pd.DataFrame(dict(t=(t - pd.Timestamp(0)).dt.total_seconds(), lat=q.BEGIN_LAT, lon=q.BEGIN_LON, mag=q.MAGNITUDE, src="events")))
    r = pd.concat([a, *L]).dropna()
    return r[(r.lon < -60) & (r.lat > 20) & (r.mag > 0) & (r.mag < 10)].sort_values("t").reset_index(drop=True)


def en(lat, lon, la0, lo0):
    """km east and north of a place (good to 1% within 300 km)."""
    return (lon - lo0) * 111.2 * np.cos(np.radians((lat + la0) / 2)), (lat - la0) * 111.2


def tracks(c):
    """Speed of every cell track of at least 4 scans: rows t, lat, lon, u, v (km/s)."""
    c = c.sort_values(["radar", "id", "t"])
    x, y = en(c.lat, c.lon, 38.0, -97.0)
    x = (c.lon + 97) * 111.2 * np.cos(np.radians(c.lat))
    new = (c.radar != c.radar.shift()) | (c.id != c.id.shift()) | (c.t.diff() > 900) | (np.hypot(x.diff(), y.diff()) > 12)
    c = c.assign(x=x, y=y, k=new.cumsum())
    g = c.groupby("k")
    m = g[["t", "x", "y"]].transform("mean")
    dt, dx, dy = c.t - m.t, c.x - m.x, c.y - m.y
    s = pd.DataFrame(dict(k=c.k, tt=dt * dt, tx=dt * dx, ty=dt * dy)).groupby("k").sum()
    o = g.agg(n=("t", "size"), t=("t", "mean"), lat=("lat", "mean"), lon=("lon", "mean"), first=("t", "min"), last=("t", "max"))
    o["u"], o["v"] = s.tx / s.tt, s.ty / s.tt
    o = o[(o.n >= 4) & (np.hypot(o.u, o.v) < 0.035)]
    return o


def day(a):
    d, r, sea = a
    c = pd.read_parquet(f"{WORK}/cells/{d}.parquet")
    c = c[(c.km <= 200) & c.radar.isin(NEXRAD)].reset_index(drop=True)
    t0 = (pd.Timestamp(d) - pd.Timestamp(0)).total_seconds() + 43200
    r = r[(r.t >= t0) & (r.t < t0 + 86400)].reset_index(drop=True)
    tr = tracks(c)
    if not len(r) or not len(tr):
        return [], []
    u, v = np.full(len(r), np.nan), np.full(len(r), np.nan)
    for i, q in enumerate(r.itertuples()):
        dx, dy = en(tr.lat.to_numpy(), tr.lon.to_numpy(), q.lat, q.lon)
        k = (np.hypot(dx, dy) < 150) & (tr["first"].to_numpy() < q.t + 1800) & (tr["last"].to_numpy() > q.t - 3600)
        if k.sum() >= 5:
            u[i], v[i] = np.median(tr.u.to_numpy()[k]), np.median(tr.v.to_numpy()[k])
    r["u"], r["v"] = u, v
    r = r.dropna().reset_index(drop=True)
    # Chains: reports that fit onto one moving point.
    n, par = len(r), list(range(len(r)))

    def root(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i

    T, LA, LO, U, V = (r[k].to_numpy() for k in ("t", "lat", "lon", "u", "v"))
    for i in range(n):
        j = np.arange(i + 1, np.searchsorted(T, T[i] + JOIN_MIN * 60, "right"))
        if len(j):
            dx, dy = en(LA[j], LO[j], LA[i], LO[i])
            dt = T[j] - T[i]
            for k in j[np.hypot(dx - U[i] * dt, dy - V[i] * dt) <= JOIN_KM]:
                par[root(k)] = root(i)
    r["storm"] = [root(i) for i in range(n)]
    out, way = [], []
    for s, g in r.groupby("storm"):
        big = g.mag.max()
        if big >= GIANT:
            z, kind = g[g.mag >= GIANT].iloc[0], 1
        elif SMALL[0] <= big <= SMALL[1]:
            z, kind = g[g.mag == big].iloc[0], 0
        else:
            continue
        name = f"{d}-{s}"
        o = dict(name=name, day=d, giant=kind, t=z.t, lat=z.lat, lon=z.lon, size=big, size_t=z.mag, reports=len(g), places=len(g[["lat", "lon"]].round(2).drop_duplicates()), first=g.t.min(), last=g.t.max(), u=z.u, v=z.v, why="")
        if not kind:
            dt = T - z.t
            dx, dy = en(LA, LO, z.lat, z.lon)
            if ((np.abs(dt) <= 5400) & (np.hypot(dx - z.u * dt, dy - z.v * dt) <= 20) & (r.mag.to_numpy() >= GRAY)).any():
                out.append(o | dict(why="larger hail near"))
                continue
        w, why = follow(c, z)
        out.append(o | why)
        for q in w:
            way.append(dict(name=name, **q))
    return out, way


def follow(c, z):
    """The storm's cell at the report on the nearest radar that sees it well, and its way back up to 2 hours."""
    dx, dy = en(c.lat.to_numpy(), c.lon.to_numpy(), z.lat, z.lon)
    dt = c.t.to_numpy() - z.t
    near = (np.abs(dt) <= 420) & (np.hypot(dx - z.u * dt, dy - z.v * dt) <= CELL_KM)
    q = c[near]
    if not len(q):
        return [], dict(why="no cell at the report")
    # Radars by the distance of the place itself: 35 to 115 km now, and 30 to 120 on the way in.
    q = q.assign(off=np.abs(dt[near]), far=np.hypot(dx - z.u * dt, dy - z.v * dt)[near])
    med = q.groupby("radar").km.median()
    med = med[(med >= 35) & (med <= 115)].sort_values()
    best = None
    for radar in med.index:
        a = c[c.radar == radar]
        k = q[q.radar == radar]
        k = k[k.off <= k.off.min() + 60]
        s = k.sort_values(["mesh", "far"], ascending=[False, True]).iloc[0]
        w = back(a, s, z)
        d = np.array([p["km"] for p in w if p["lead"] >= -45])
        if len(d) < 4 or d.min() < 30 or d.max() > 120:
            best = best or ([], dict(why="too near, too far or too short on radar"))
            continue
        return w, dict(why="", radar=radar, cell_t=s.t, cell_lat=s.lat, cell_lon=s.lon, cell_km=s.km, mesh_t=max(s.mesh, 0), age=-w[-1]["lead"])
    return best or ([], dict(why="no radar at 35 to 115 km"))


def back(a, s, z):
    a = a[(a.t <= s.t) & (a.t >= z.t - 7800)]
    u, v = z.u, z.v
    lat, lon, t, cid, out, lost = s.lat, s.lon, s.t, s.id, [], 0
    for T, g in reversed(list(a.groupby("t"))):
        dt = T - t
        px, py = u * dt, v * dt
        dx, dy = en(g.lat.to_numpy(), g.lon.to_numpy(), lat, lon)
        e = np.hypot(dx - px, dy - py) - 3 * (g.id.to_numpy() == cid)
        i = int(np.argmin(e))
        if e[i] > 5:
            lost += 1
            if lost > 2:
                break
            continue
        lost = 0
        q = g.iloc[i]
        lat, lon, t, cid = q.lat, q.lon, q.t, q.id
        out.append(dict(t=t, lead=(t - z.t) / 60, lat=lat, lon=lon, km=q.km, mesh=max(q.mesh, 0), sev=q.sevprob, id=cid))
        # Its own speed, once there's enough of a way; the hour's median before.
        p = [o for o in out if o["t"] <= t + 1800]
        if len(p) >= 5 and p[0]["t"] - p[-1]["t"] >= 900:
            tt = np.array([o["t"] for o in p]) - t
            x, y = en(np.array([o["lat"] for o in p]), np.array([o["lon"] for o in p]), lat, lon)
            uu, vv = np.polyfit(tt, x, 1)[0], np.polyfit(tt, y, 1)[0]
            if np.hypot(uu - z.u, vv - z.v) < 0.012:
                u, v = uu, vv
    return out


def people(o):
    """People within 8 km of the way from 10 minutes before T to 10 after, and the sun's height at T."""
    p = pd.read_csv(f"{RAW}/people.txt", encoding="utf-8-sig")
    la, lo, n = p.LATITUDE.to_numpy(), p.LONGITUDE.to_numpy(), p.POPULATION.to_numpy()
    out = []
    for q in o.itertuples():
        k = (np.abs(la - q.lat) < 0.35) & (np.abs(lo - q.lon) < 0.45)
        dx, dy = en(la[k], lo[k], q.lat, q.lon)
        s = np.clip((dx * q.u + dy * q.v) / max(q.u**2 + q.v**2, 1e-9), -600, 600)
        out.append(n[k][np.hypot(dx - q.u * s, dy - q.v * s) <= 8].sum())
    g = pd.to_datetime(o.t, unit="s")
    dec = np.radians(-23.44) * np.cos(2 * np.pi * (g.dt.dayofyear + 10) / 365.25)
    ha = np.radians((g.dt.hour + g.dt.minute / 60 - 12) * 15 + o.lon)
    a = np.radians(o.lat)
    return o.assign(people=out, sun=np.degrees(np.arcsin(np.sin(a) * np.sin(dec) + np.cos(a) * np.cos(dec) * np.cos(ha))))


if __name__ == "__main__":
    part = sys.argv[1]
    check(part)
    sp = spells(part)
    days = [d for s in sp for d in s]
    r = reports()
    b = (pd.to_datetime(days) - pd.Timestamp(0)).total_seconds() + 43200
    jobs = [(d, r[(r.t >= x - 1) & (r.t <= x + 86401)], None) for d, x in zip(days, b)]
    with Pool(4) as p:
        got = p.map(day, jobs, chunksize=4)
    o = people(pd.DataFrame([x for g in got for x in g[0]]))
    o["spell"] = o.day.map({d: i for i, s in enumerate(sp) for d in s})
    o.to_parquet(f"{WORK}/storms-{part}.parquet")
    pd.DataFrame([x for g in got for x in g[1]]).to_parquet(f"{WORK}/way-{part}.parquet")
    print(o.groupby(["giant", "why"]).size().to_string())
