"""
Height of 0 C from NOAA's hourly model for every year alike: down from 500 mb to where the temperature first passes 0 C, on a straight line
between the levels 500, 700, 850 and 1,000 mb (the files have no melting level of their own before 2016).
Against the model's own on 46 teaching days, 12,431 storm places: 65 m apart in the middle, 222 m at the 90% mark.
The run and when it counts: as tornado-volume/whole.py's `freezing`. No crossing: missing.
"""
import datetime as dt

import files as F
import numpy as np
import whole as W

LEVELS = ("500 mb", "700 mb", "850 mb", "1000 mb")


def field(key, rows, name, level):
    import eccodes as E

    i = next(i for i, l in enumerate(rows) if l[3] == name and l[4] == level)
    h = E.codes_new_from_message(F.radar.get(key, {"Range": f"bytes={rows[i][1]}-{int(rows[i + 1][1]) - 1}"}).content)
    z = E.codes_get_values(h).reshape(E.codes_get(h, "Ny"), E.codes_get(h, "Nx"))
    E.codes_release(h)
    return z


def crossing(t, z):
    """t (C) and z (m), from the highest level down."""
    out = np.full(t[0].shape, np.nan)
    for i in range(len(t) - 1):
        k = np.isnan(out) & (t[i] <= 0) & (t[i + 1] > 0)
        out[k] = z[i][k] + (z[i + 1][k] - z[i][k]) * -t[i][k] / (t[i + 1][k] - t[i][k])
    return out


def freezing(t, places):
    """km above the sea at [(lat, lon)], from the newest run that was there at the hour of t."""
    import pyproj

    for lag in (3, 4, 5, 6):
        run = dt.datetime.fromtimestamp((t // 3600 - lag + 1) * 3600, F.UTC)
        key = f"{W.HRRR}/hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{lag:02d}.grib2"
        idx = F.radar.get(key + ".idx")
        if idx is None:
            continue
        up = dt.datetime.strptime(idx.headers["Last-Modified"], "%a, %d %b %Y %H:%M:%S %Z").replace(tzinfo=F.UTC).timestamp()
        if (up if up < run.timestamp() + 86400 else run.timestamp() + 7200) > t // 3600 * 3600:
            continue
        rows = [l.split(":") for l in idx.text.strip().split("\n")]
        p = pyproj.Proj(proj="lcc", lat_1=38.5, lat_2=38.5, lat_0=38.5, lon_0=-97.5, R=6371229)
        x0, y0 = p(-122.719528, 21.138123)
        la, lo = np.array(places, float).reshape(-1, 2).T
        x, y = p(lo, la)
        a, b = np.rint((y - y0) / 3000).astype(int), np.rint((x - x0) / 3000).astype(int)
        ok = (a >= 0) & (a < 1059) & (b >= 0) & (b < 1799)
        try:
            v = {n: [field(key, rows, n, l)[np.clip(a, 0, 1058), np.clip(b, 0, 1798)] for l in LEVELS] for n in ("TMP", "HGT")}
        except StopIteration:
            continue
        return np.where(ok, crossing([q - 273.15 for q in v["TMP"]], v["HGT"]) / 1000, np.nan).tolist()
    return [np.nan] * len(places)
