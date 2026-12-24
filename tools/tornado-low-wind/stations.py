"""
Airport stations of some days, one parquet a day (12 to 12 UTC): wind (m/s), temperature, dew point (°C), pressure (hPa), cloud base (m).

  python stations.py <folder> <list of days>

From the Iowa Environmental Mesonet: one request a day for all stations, 20 s between two, nothing asked twice.
Hourly, special and 5-minute reports. Only stations in and near the 48 states are kept.
"""
import io
import os
import sys
import time

import numpy as np
import pandas as pd
import requests

import days as D

URL = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py"
WANT = ("drct", "sknt", "gust", "tmpf", "dwpf", "alti", "skyc1", "skyl1", "skyc2", "skyl2")


def ask(day):
    a = pd.Timestamp(day + "T12:00Z")
    p = [("data", c) for c in WANT] + [("report_type", r) for r in (1, 3, 4)]
    p += [("tz", "Etc/UTC"), ("format", "onlycomma"), ("latlon", "yes"), ("elev", "yes"), ("missing", "empty"), ("trace", "empty"), ("direct", "no")]
    p += [("sts", a.strftime("%Y-%m-%dT%H:%MZ")), ("ets", (a + pd.Timedelta("1D")).strftime("%Y-%m-%dT%H:%MZ"))]
    for k in range(6):
        try:
            r = requests.get(URL, params=p, timeout=600)
            if r.status_code == 200 and r.text.startswith("station,valid"):
                return pd.read_csv(io.StringIO(r.text), low_memory=False)
            why = f"{r.status_code} {r.text[:80]!r}"
        except requests.RequestException as e:
            why = type(e).__name__
        print(day, why, flush=True)
        time.sleep(90 * (k + 1))
    raise SystemExit("the server doesn't want to; not asked further")


def tidy(q):
    q = q[q.lat.between(23, 51) & q.lon.between(-128, -64)].reset_index(drop=True)
    kt = 0.514444
    base = np.minimum(*(np.where(q[f"skyc{k}"].isin(["BKN", "OVC", "VV"]), q[f"skyl{k}"] * 0.3048, np.inf) for k in (1, 2)))
    w, a = q.sknt * kt, np.radians(q.drct.where(q.sknt != 0, 0))
    o = pd.DataFrame({
        "id": q.station.astype(str), "t": pd.to_datetime(q.valid, utc=True).astype("datetime64[s, UTC]").astype("int64"), "lat": q.lat, "lon": q.lon, "z": q.elevation,
        "u": -w * np.sin(a), "v": -w * np.cos(a), "gust": q.gust * kt, "tc": (q.tmpf - 32) / 1.8, "tdc": (q.dwpf - 32) / 1.8, "p": q.alti * 33.8639, "base": np.where(np.isfinite(base), base, np.nan),
    })  # fmt: skip
    o = o.astype({c: np.float32 for c in o if c not in ("id", "t")})
    return o.sort_values(["id", "t"]).drop_duplicates(["id", "t"], keep="last").reset_index(drop=True)


if __name__ == "__main__":
    folder = sys.argv[1]
    os.makedirs(folder, exist_ok=True)
    ds = [d for d in D.allowed(open(sys.argv[2]).read().split()) if not os.path.exists(f"{folder}/{d}.parquet")]
    for k, d in enumerate(ds):
        s = time.time()
        q = tidy(ask(d))
        q.to_parquet(f"{folder}/{d}.part", compression="zstd")
        os.rename(f"{folder}/{d}.part", f"{folder}/{d}.parquet")
        print(k + 1, "/", len(ds), d, len(q), "reports", q.id.nunique(), "stations", round(time.time() - s), "s", flush=True)
        time.sleep(20)
