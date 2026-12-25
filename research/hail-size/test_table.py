"""python test_table.py: an invented storm that moves east past reports; are they given to the right storm and half hour?"""
import numpy as np
import pandas as pd

import table as T

T.PEOPLE = (T.cKDTree(T.xyz(np.array([35.0, 35.0, 37.0]), np.array([-97.0, -96.6, -97.0]))), np.array([9000.0, 5000.0, 70000.0]))
b = 1_600_000_000 // 86400 * 86400 + 43200.0
t = b + 3600 + np.arange(13) * 300  # an hour, a scan every 5 minutes, 15 m/s to the east
lon = lambda s, l0=-97.2: l0 + 0.015 * s / (T.KM * np.cos(np.radians(35)))
one = pd.DataFrame(dict(lon=lon(t - t[0]), lat=35.0, radar="KTLX", id="A1", size=np.where(np.arange(13) < 6, 1.0, 2.5), t=t, km=40.0))
two = one.assign(id="B2", lat=35.2, size=0.5)
r = lambda s, dy, z, l=None: (t[0] + s, 35.0 + dy, (lon(s) if l is None else l), z)
rep = pd.DataFrame([r(600, 0.02, 1.0), r(2400, 0.0, 1.75), r(2700, 0.05, 2.0), r(4000, 0.0, 3.0), r(4500, 0.0, 4.0), r(1500, 0.19, 1.5), r(5200, 0.0, 4.5), r(600, 1.0, 1.25)], columns=["t", "lat", "lon", "size"]).assign(src="x").sort_values("t")
o, lost = T.day(("x", pd.concat([one, two]), rep, b))
print(o[["storm", "half", "size", "people", "ground", "places", "beside"]].to_string())
print(lost.to_string())
a = o.set_index(["storm", "half"])
assert a.loc[(0, 0), "ground"] == 1.0 and a.loc[(0, 0), "size"] == 1.0 and a.loc[(0, 0), "people"] == 9000
assert a.loc[(0, 1), "ground"] == 2.0 and a.loc[(0, 1), "size"] == 2.5 and a.loc[(0, 1), "places"] == 2
assert a.loc[(0, 2), "ground"] == 4.0 and a.loc[(0, 2), "places"] == 2  # 400 and 900 s after the last scan: moved on 10 minutes, and the hail fell for 10
assert a.loc[(1, 0), "ground"] == 1.5 and a.loc[(1, 0), "beside"] == 1.0  # nearest storm is the small one, the larger one beside it is told
assert sorted(lost["size"]) == [1.25, 4.5]  # too far away; 1,600 s after the last scan
print("fine")
