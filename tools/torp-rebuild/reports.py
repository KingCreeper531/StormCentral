"""Storm reports 2011 to 2018 (NOAA Storm Events) as points a minute apart, and the radars. All times epoch seconds."""
import datetime as dt
import glob
import json
import os
import re

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
OUTSIDE = {"ALASKA", "HAWAII", "PUERTO RICO", "GUAM", "AMERICAN SAMOA", "VIRGIN ISLANDS", "GUAM WATERS", "HAWAII WATERS"}
KINDS = {"Tornado": 0, "Hail": 1, "Thunderstorm Wind": 2}


def radars():
    """ICAO → (lat, lon), radars of the 48 states."""
    d = json.load(open(f"{HERE}/../tornado-look/radars.json"))
    return {"K" + k: tuple(v) for k, v in d.items() if 24 < v[0] < 50 and -126 < v[1] < -66}


def km(lat1, lon1, lat2, lon2):
    a, b = np.radians(lat1), np.radians(lat2)
    h = np.sin((b - a) / 2) ** 2 + np.cos(a) * np.cos(b) * np.sin(np.radians(np.asarray(lon2) - lon1) / 2) ** 2
    return 2 * 6371.0088 * np.arcsin(np.sqrt(np.minimum(1, h)))


def newest(folder, year):
    """The newest edition of a year's file (the name carries its date)."""
    return max(glob.glob(f"{folder}/StormEvents_details*_d{year}_c*.csv.gz"), key=lambda f: f[-15:-7])


def _seconds(text, zone):
    off = int(re.search(r"-?\d+$", zone)[0])
    return int((dt.datetime.strptime(text, "%d-%b-%y %H:%M:%S") - dt.timedelta(hours=off)).replace(tzinfo=dt.timezone.utc).timestamp())


def reports(folder, years):
    """One row per report: id, kind (0 tornado, 1 hail, 2 wind), surveyed, ef, t0, t1, lat0, lon0, lat1, lon1."""
    rows = []
    for y in years:
        d = pd.read_csv(newest(folder, y), dtype=str)
        d = d[d.EVENT_TYPE.isin(KINDS) & ~d.STATE.isin(OUTSIDE)].dropna(subset=["BEGIN_LAT", "BEGIN_LON"])
        for r in d.itertuples():
            la, lo = float(r.BEGIN_LAT), float(r.BEGIN_LON)
            la1, lo1 = (float(r.END_LAT), float(r.END_LON)) if isinstance(r.END_LAT, str) and isinstance(r.END_LON, str) else (la, lo)
            if km(la, lo, la1, lo1) > 300:
                la1, lo1 = la, lo
            try:
                t0, t1 = _seconds(r.BEGIN_DATE_TIME, r.CZ_TIMEZONE), _seconds(r.END_DATE_TIME, r.CZ_TIMEZONE)
            except (TypeError, ValueError):
                continue
            m = re.search(r"\d", r.TOR_F_SCALE) if isinstance(r.TOR_F_SCALE, str) else None
            rows.append([int(r.EVENT_ID), KINDS[r.EVENT_TYPE], r.SOURCE == "NWS Storm Survey", int(m[0]) if m else -1, t0, min(max(t0, t1), t0 + 6 * 3600), la, lo, la1, lo1, r.STATE])
    return pd.DataFrame(rows, columns="id kind surveyed ef t0 t1 lat0 lon0 lat1 lon1 state".split()).drop_duplicates("id").sort_values("t0", ignore_index=True)


def points(rep):
    """Every report a minute apart along a straight line: id, kind, surveyed, ef, t, lat, lon, off (minutes to the nearer end)."""
    out = []
    for r in rep.itertuples():
        n = int((r.t1 - r.t0) // 60)
        t = r.t0 + 60 * np.arange(n + 1)
        f = (t - r.t0) / max(1, r.t1 - r.t0)
        out.append(np.stack([np.full(n + 1, r.id), np.full(n + 1, r.kind), np.full(n + 1, r.surveyed), np.full(n + 1, r.ef), t, r.lat0 + (r.lat1 - r.lat0) * f, r.lon0 + (r.lon1 - r.lon0) * f, np.minimum(t - r.t0, r.t1 - t) / 60], 1))
    return pd.DataFrame(np.concatenate(out), columns="id kind surveyed ef t lat lon off".split()).astype({"id": int, "kind": int, "surveyed": bool, "ef": int})
