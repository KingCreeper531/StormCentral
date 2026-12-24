"""Tornadoes (NOAA Storm Events, joined over county lines) and tornado warnings, in epoch seconds and degrees."""
import datetime as dt
import re

import numpy as np
import pandas as pd

R = 6371.0088
OUTSIDE = {"ALASKA", "HAWAII", "PUERTO RICO", "GUAM", "AMERICAN SAMOA", "VIRGIN ISLANDS", "GUAM WATERS", "HAWAII WATERS"}


def km(lat1, lon1, lat2, lon2):
    a, b = np.radians(lat1), np.radians(lat2)
    h = np.sin((b - a) / 2) ** 2 + np.cos(a) * np.cos(b) * np.sin(np.radians(np.asarray(lon2) - lon1) / 2) ** 2
    return 2 * R * np.arcsin(np.sqrt(np.minimum(1, h)))


def moved(lat, lon, east_km, north_km):
    return lat + north_km / 111.195, lon + east_km / (111.195 * np.cos(np.radians(lat)))


def _seconds(text, zone):
    # "30-MAR-22 18:47:00" in the zone's standard time ("CST-6").
    off = int(re.search(r"-?\d+$", zone)[0])
    return int((dt.datetime.strptime(text, "%d-%b-%y %H:%M:%S") - dt.timedelta(hours=off)).replace(tzinfo=dt.timezone.utc).timestamp())


def tornadoes(files):
    """One row per tornado: t0, t1, lat0, lon0, lat1, lon1, ef (-1: unknown), id and its pieces."""
    rows = []
    for f in files:
        d = pd.read_csv(f, dtype=str, usecols=["EVENT_ID", "STATE", "EVENT_TYPE", "BEGIN_DATE_TIME", "END_DATE_TIME", "CZ_TIMEZONE", "TOR_F_SCALE", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON"])
        d = d[(d.EVENT_TYPE == "Tornado") & ~d.STATE.isin(OUTSIDE)].dropna(subset=["BEGIN_LAT", "BEGIN_LON"])
        for r in d.itertuples():
            m = re.search(r"\d", r.TOR_F_SCALE) if isinstance(r.TOR_F_SCALE, str) else None
            la, lo = float(r.BEGIN_LAT), float(r.BEGIN_LON)
            la1, lo1 = (float(r.END_LAT), float(r.END_LON)) if isinstance(r.END_LAT, str) else (la, lo)
            t0, t1 = _seconds(r.BEGIN_DATE_TIME, r.CZ_TIMEZONE), _seconds(r.END_DATE_TIME, r.CZ_TIMEZONE)
            rows.append([t0, max(t0, t1), la, lo, la1, lo1, int(m[0]) if m else -1, r.EVENT_ID])
    rows.sort()
    out = []
    for r in rows:
        # The next piece of one that ended here a moment ago?
        for q in reversed(out[-400:]):
            if abs(r[0] - q["pieces"][-1][1]) <= 180 and km(r[2], r[3], q["pieces"][-1][4], q["pieces"][-1][5]) <= 3 and r[7] != q["pieces"][-1][7]:
                q["pieces"].append(r)
                break
        else:
            out.append({"pieces": [r]})
    for q in out:
        p = q["pieces"]
        q |= {"t0": p[0][0], "t1": max(x[1] for x in p), "ef": max(x[6] for x in p), "id": p[0][7], "lat": p[0][2], "lon": p[0][3]}
    return out


def places(tor, times):
    """Where a tornado is at each time (NaN when it isn't): lat, lon."""
    lat, lon = np.full(len(times), np.nan), np.full(len(times), np.nan)
    for t0, t1, a0, o0, a1, o1, _, _ in tor["pieces"]:
        k = (times >= t0) & (times <= t1)
        f = np.zeros(len(times)) if t1 == t0 else (times - t0) / (t1 - t0)
        lat[k], lon[k] = (a0 + (a1 - a0) * f)[k], (o0 + (o1 - o0) * f)[k]
    return lat, lon


def warnings(files):
    """Tornado warnings: first polygon, issue and expiry."""
    import shapefile
    from shapely.geometry import shape

    def sec(s):
        return int(dt.datetime.strptime(s, "%Y%m%d%H%M").replace(tzinfo=dt.timezone.utc).timestamp())

    out = []
    for f in files:
        r = shapefile.Reader(f)
        for rec, shp in zip(r.iterRecords(), r.iterShapes()):
            if rec["PHENOM"] != "TO" or rec["SIG"] != "W" or not shp.points:
                continue
            # "EXPIRED" is when it really ended (cancelled early or run out).
            out.append({"t0": sec(rec["ISSUED"]), "t1": sec(rec["EXPIRED"]), "area": shape(shp.__geo_interface__), "id": f"{rec['WFO']}{rec['VTEC_YR']}-{rec['ETN']}"})
    return sorted(out, key=lambda w: w["t0"])
