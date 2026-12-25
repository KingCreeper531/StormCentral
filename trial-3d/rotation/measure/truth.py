"""
The tornadoes with a surveyed path and times that two of NOAA's sources agree on. No radar data is read here.

  python truth.py <folder with dat.json and se-<year>.csv.gz> <out.json>

Path: the line of NOAA's Damage Assessment Toolkit. Times: its start and end, kept only when Storm Events has the same
tornado with a start and an end within 3 minutes of them. Where Storm Events also gives the minute at a county line, the
tornado is there at that minute. In between it moves evenly along its path.
"""
import datetime as dt
import json
import sys

import numpy as np

KM = 111.195
SLACK_S, NEAR_KM = 180, 3.0


def day_of(t):
    """The day a moment belongs to: from 12 to 12 UTC, named after the day it begins on."""
    return str((dt.datetime.fromtimestamp(t, dt.timezone.utc) - dt.timedelta(hours=12)).date())


def plane(lat0, lon0):
    c = KM * np.cos(np.radians(lat0))
    return lambda lat, lon: np.stack([(np.asarray(lon) - lon0) * c, (np.asarray(lat) - lat0) * KM], -1)


def on_path(xy, p):
    """How far along the path (km) the nearest place to `p` is, and how far off it is."""
    a, b = xy[:-1], xy[1:]
    d = b - a
    L = np.maximum(np.hypot(*d.T), 1e-9)
    t = np.clip(((p - a) * d).sum(1) / L**2, 0, 1)
    e = np.hypot(*(a + d * t[:, None] - p).T)
    i = int(e.argmin())
    return float(np.r_[0, np.cumsum(L)][i] + L[i] * t[i]), float(e[i])


def storm_events(folder, years):
    import pandas as pd

    d = pd.concat([pd.read_csv(f"{folder}/se-{y}.csv.gz", low_memory=False) for y in years])
    d = d[d.EVENT_TYPE.eq("Tornado") & d.BEGIN_LAT.notna() & d.END_LAT.notna()].copy()
    # Local standard time, also in summer: "CST-6".
    off = d.CZ_TIMEZONE.str.extract(r"-(\d+)")[0].astype(float) * 3600
    for a, b in (("BEGIN_DATE_TIME", "t0"), ("END_DATE_TIME", "t1")):
        d[b] = (pd.to_datetime(d[a], format="%d-%b-%y %H:%M:%S") - pd.Timestamp(0)).dt.total_seconds() + off
    return d


def join(line, se):
    """One tornado, or the reason why it isn't used."""
    if not line["starttime"] or not line["endtime"] or len(line["paths"]) != 1 or len(line["paths"][0]) < 2:
        return "no times or no single line"
    a, b = line["starttime"] / 1000, line["endtime"] / 1000
    lon, lat = np.array(line["paths"][0], float)[:, :2].T
    f = plane(lat.mean(), lon.mean())
    xy = f(lat, lon)
    keep = np.r_[True, np.hypot(*np.diff(xy, axis=0).T) > 1e-6]
    xy, lat, lon = xy[keep], lat[keep], lon[keep]
    if len(xy) < 2:
        return "no single line"
    s = se[(se.t0 <= b + 600) & (se.t1 >= a - 600)]
    segs = []
    for x in s.itertuples():
        i, e = on_path(xy, f(x.BEGIN_LAT, x.BEGIN_LON)), on_path(xy, f(x.END_LAT, x.END_LON))
        if i[1] <= NEAR_KM and e[1] <= NEAR_KM:
            segs.append((x.t0, x.t1, i[0], e[0], x.TOR_F_SCALE))
    if not segs:
        return "not in Storm Events"
    segs.sort()
    t0, t1 = segs[0][0], max(x[1] for x in segs)
    if abs(t0 - a) > SLACK_S or abs(t1 - b) > SLACK_S:
        return "the two sources differ in time"
    long = float(np.hypot(*np.diff(xy, axis=0).T).sum())
    if sum((x[3] - x[2]) for x in segs) < 0:
        xy, lat, lon = xy[::-1], lat[::-1], lon[::-1]
        segs = [(*x[:2], long - x[2], long - x[3], x[4]) for x in segs]
    knots = [(t0, 0.0)]
    for x in segs[1:]:
        if x[0] > knots[-1][0] and x[2] > knots[-1][1] and x[0] < t1 and x[2] < long:
            knots.append((x[0], x[2]))
    knots.append((t1, long))
    if t1 <= t0:
        return "no duration"
    v = [(q[1] - p[1]) * 1000 / (q[0] - p[0]) for p, q in zip(knots, knots[1:])]
    if min(v) < 3 or max(v) > 45:
        return "the times give an impossible speed"
    return dict(id=line["objectid"], name=line["event_id"], day=line["day"], ef=line["efscale"], t0=t0, t1=t1, km=round(long, 2), lat=np.round(lat, 5).tolist(), lon=np.round(lon, 5).tolist(), knots=[[k[0], round(k[1], 3)] for k in knots])


def place(tor, t):
    """Where the survey says the tornado was: (lat, lon), None before or after."""
    k = np.array(tor["knots"])
    if t < k[0, 0] or t > k[-1, 0]:
        return None
    lat, lon = np.array(tor["lat"]), np.array(tor["lon"])
    xy = plane(lat.mean(), lon.mean())(lat, lon)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
    at = np.interp(t, k[:, 0], k[:, 1]) * s[-1] / k[-1, 1]
    return float(np.interp(at, s, lat)), float(np.interp(at, s, lon))


if __name__ == "__main__":
    folder, out = sys.argv[1:3]
    days = set(open(__file__.replace("truth.py", "open-days.txt")).read().split())
    se = storm_events(folder, [2020, 2021, 2022])
    se = se[[day_of(t) in days for t in se.t0]]
    got, why, seen = [], {}, set()
    for x in json.load(open(f"{folder}/dat.json")):
        r = join(x, se) if x["day"] in days else "day not open"
        if isinstance(r, dict) and (r["t0"], round(r["lat"][0], 1), round(r["lon"][0], 1)) in seen:
            r = "twice"
        if isinstance(r, str):
            why[r] = why.get(r, 0) + 1
        else:
            seen.add((r["t0"], round(r["lat"][0], 1), round(r["lon"][0], 1)))
            got.append(r)
    json.dump(got, open(out, "w"))
    print(len(got), "tornadoes;", why)
