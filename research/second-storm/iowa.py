"""
The gaps: the same count from Iowa State's list, which the app reads, on five days of the first half with 200 visits or more
(drawn with a fixed seed).   python iowa.py <folder>
"""
import io
import os
import sys
import time

import numpy as np
import pandas as pd
import requests

import count as C
import visits as V

T = V.T
folder = sys.argv[1]
P = pd.read_parquet(f"{folder}/places.parquet")
V.PLACES = (P, V.cKDTree(T.xyz(P.lat.to_numpy(), P.lon.to_numpy())))
a = C.load(folder, "first")
n = a.day.value_counts()
days = sorted(str(d) for d in np.random.default_rng(20261225).choice(sorted(n[n >= 200].index), 5, replace=False))
yes = np.zeros((3, 2))
for d in days:
    b = (pd.Timestamp(d) - pd.Timestamp(0)).total_seconds() + 43200
    f = f"{folder}/iowa-{d}.csv"
    if not os.path.exists(f):
        e = pd.Timestamp(d) + pd.Timedelta(hours=40)
        x = requests.get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&sts={d}T11:00Z&ets={e:%Y-%m-%dT%H:%M}Z", timeout=300)
        x.raise_for_status()
        open(f, "w").write(x.text)
        time.sleep(1.5)
    c = pd.read_csv(f, low_memory=False)
    c = pd.DataFrame(dict(radar="K" + c.NEXRAD.astype(str), id=c.STORM_ID, lat=c.LAT, lon=c.LON, size=pd.to_numeric(c.MAX_SIZE, errors="coerce").fillna(0.0), t=(pd.to_datetime(c.VALID.astype(str), format="%Y%m%d%H%M") - pd.Timestamp(0)).dt.total_seconds()))
    c = c[c.radar.isin(T.R.index)].drop_duplicates(["radar", "id", "t"]).reset_index(drop=True)
    km, i = T.TREE.query(T.xyz(c.lat.to_numpy(), c.lon.to_numpy()))
    c = c.assign(km=km)[(T.R.index.to_numpy()[i] == c.radar.to_numpy()) & (km >= 10) & (km <= 200)]
    for k, (name, o) in enumerate((("NOAA's archive", a[a.day == d]), ("Iowa State, cells with hail", V.day((d, c[c["size"] > 0], b))), ("Iowa State, all cells", V.day((d, c, b))))):
        o = o[o.listed.astype(bool)]
        h = o.wait <= 120
        yes[k] += h.sum(), len(o)
        print(f"{d}  {name:28s} {len(o):5d} visits, {100 * h.mean():5.1f} of 100 with another storm; of these on the list already {100 * o.there[h].astype(bool).mean():5.1f}; same storm refused {100 * (o.same > 0).mean():.1f}", flush=True)
print("together", [f"{100 * x / y:.1f} of {int(y)}" for x, y in yes])
