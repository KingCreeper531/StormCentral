"""
The air around each storm from HRRR's analysis of the full hour before zero (T minus 10 minutes), median within 40 km.

  python air.py <storms.parquet> <out.parquet> [downloads at a time, 4]
"""
import datetime as dt
import http.client
import sys
import urllib.error
import urllib.request
from multiprocessing import Pool

import numpy as np
import pandas as pd

URL = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"
WANT = {("HGT", "0C isotherm"): "h0", ("HGT", "surface"): "hs", ("HGT", "500 mb"): "h500", ("TMP", "500 mb"): "t500", ("HGT", "700 mb"): "h700", ("TMP", "700 mb"): "t700", ("CAPE", "90-0 mb above ground"): "cape", ("CAPE", "surface"): "sbcape", ("CIN", "90-0 mb above ground"): "cin", ("VUCSH", "0-6000 m above ground"): "su", ("VVCSH", "0-6000 m above ground"): "sv", ("USTM", "0-6000 m above ground"): "bu", ("VSTM", "0-6000 m above ground"): "bv", ("HLCY", "3000-0 m above ground"): "srh3", ("DPT", "2 m above ground"): "td", ("TMP", "2 m above ground"): "t2"}


def get(url, rng=None, tries=4):
    for k in range(tries):
        try:
            q = urllib.request.Request(url, headers={"Range": rng} if rng else {})
            return urllib.request.urlopen(q, timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                return None
        except (OSError, http.client.HTTPException):  # also half a file
            pass
    return None


def hour(a):
    import eccodes as E
    import pyproj

    when, g = a
    p = pyproj.Proj(proj="lcc", lat_1=38.5, lat_2=38.5, lat_0=38.5, lon_0=-97.5, R=6371229)
    x0, y0 = p(-122.719528, 21.138123)
    for back in (0, 1, 2):
        w = dt.datetime.fromtimestamp(when - back * 3600, dt.timezone.utc)
        key = f"{URL}/hrrr.{w:%Y%m%d}/conus/hrrr.t{w:%H}z.wrfsfcf00.grib2"
        idx = get(key + ".idx")
        if idx:
            break
    else:
        return [dict(name=n, air="no file") for n in g.name]
    L = [l.split(":") for l in idx.decode().strip().split("\n")]
    f = {}
    for i, l in enumerate(L):
        k = WANT.get((l[3], l[4]))
        if k and k not in f:
            raw = get(key, f"bytes={l[1]}-{int(L[i + 1][1]) - 1 if i + 1 < len(L) else ''}")
            if raw is None or raw[:4] != b"GRIB":
                continue
            h = E.codes_new_from_message(raw)
            f[k] = E.codes_get_values(h).reshape(E.codes_get(h, "Ny"), E.codes_get(h, "Nx")).astype(np.float32)
            E.codes_release(h)
    out = []
    for r in g.itertuples():
        x, y = p(r.lon, r.lat)
        i, j = int(round((x - x0) / 3000)), int(round((y - y0) / 3000))
        if not (13 < i < 1785 and 13 < j < 1045):
            out.append(dict(name=r.name, air="outside"))
            continue
        sl = (slice(j - 13, j + 14), slice(i - 13, i + 14))
        o = {k: float(np.nanmedian(np.where(np.abs(v[sl]) < 1e6, v[sl], np.nan))) for k, v in f.items()}
        t = np.sin(np.radians(38.5)) * np.radians(r.lon + 97.5)  # the grid's north is turned
        for a, b in (("su", "sv"), ("bu", "bv")):
            if a in o and b in o:
                o[a], o[b] = o[a] * np.cos(t) + o[b] * np.sin(t), o[b] * np.cos(t) - o[a] * np.sin(t)
        out.append(dict(name=r.name, air="", air_hour=w.timestamp(), **o))
    return out


if __name__ == "__main__":
    s = pd.read_parquet(sys.argv[1])
    s = s[s.why == ""]
    s = s.assign(when=(s.t - 600) // 3600 * 3600)[["name", "lat", "lon", "when"]].rename_axis(None)
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 4) as p:
        o = pd.DataFrame([x for q in p.imap_unordered(hour, list(s.groupby("when"))) for x in q])
    o["shear"] = np.hypot(o.su, o.sv)
    # The mean wind: the forecast motion of right-moving storms less its 7.5 m/s to the right of the shear.
    o["mu"], o["mv"] = o.bu - 7.5 * o.sv / o.shear, o.bv + 7.5 * o.su / o.shear
    # Files up to August 2016 have no freezing level: there it's on the line between 700 and 500 mb (h0_line: its check).
    o["h0_line"] = o.h700 + (o.t700 - 273.15) * (o.h500 - o.h700) / (o.t700 - o.t500)
    o["h0"] = o["h0"].fillna(o.h0_line) if "h0" in o else o.h0_line
    # Heights above ground of 0, -10 and -20 degrees, along a straight line to 500 mb and on with its slope.
    rate = np.clip((273.15 - o.t500) / ((o.h500 - o.h0) / 1000), 5.5, 9)
    o["z0"] = (o.h0 - o.hs) / 1000
    o["z10"], o["z20"] = o.z0 + 10 / rate, o.z0 + 20 / rate
    o.to_parquet(sys.argv[2])
    print(o.air.value_counts().to_dict(), o.isna().mean().round(3).to_dict())
