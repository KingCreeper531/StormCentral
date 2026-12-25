"""Does NOAA's yearly archive hold the same hail sizes as Iowa State's list, which the app reads?  python same.py <folder> <day, UTC>"""
import io
import sys

import pandas as pd
import requests

import table as T

folder, day = sys.argv[1:]
n = (pd.Timestamp(day) + pd.Timedelta(days=1)).strftime("%Y-%m-%d")
r = requests.get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&sts={day}T18:00Z&ets={n}T00:00Z", timeout=300)
a = pd.read_csv(io.StringIO(r.text), low_memory=False)
a = a.assign(t=(pd.to_datetime(a.VALID.astype(str), format="%Y%m%d%H%M") - pd.Timestamp(0)).dt.total_seconds() // 60, radar="K" + a.NEXRAD, size=pd.to_numeric(a.MAX_SIZE, errors="coerce"))
T.TREE = T.cKDTree(T.xyz(T.R.lat.to_numpy(), T.R.lon.to_numpy()))
b = T.cells(folder, day[:4])
b = b.assign(t=b.t // 60)
m = b[(b.t >= a.t.min()) & (b.t <= a.t.max())].merge(a[["t", "radar", "STORM_ID", "size"]].rename(columns={"STORM_ID": "id", "size": "iowa"}), on=["t", "radar", "id"], how="left")
print(day, len(m), "cells of NOAA's archive between 18 and 24 UTC;", int(m.iowa.notna().sum()), "also in Iowa State's;", f"same size {100 * (abs(m['size'] - m.iowa) < 0.01)[m.iowa.notna()].mean():.1f} of 100")
print("Iowa State's cells with a size that the archive lacks (these radars):", int((~a[(a["size"] > 0) & a.radar.isin(b.radar.unique())].set_index(["t", "radar", "STORM_ID"]).index.isin(b.set_index(["t", "radar", "id"]).index)).sum()), "of", int((a["size"] > 0).sum()), "(many lie nearer to another radar)")
print(a["size"].value_counts().sort_index().head(12).to_dict())
