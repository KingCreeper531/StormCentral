"""
What could explain a difference without the swirl: people nearby, and the tornado warning in effect at zero.

  python rivals.py warnings <out folder of sets.py> <warnings folder> [eye.csv]      Iowa State's archive, one request at a time
  python rivals.py table <out folder of sets.py> <warnings folder> <tracts.txt> <out.parquet> [eye.csv]

tracts.txt: www2.census.gov/geo/docs/reference/cenpop2020/tract/CenPop2020_Mean_TR.txt
"""
import datetime as dt
import json
import os
import sys
import time

import numpy as np
import pandas as pd
import requests
import shapely
from shapely.geometry import shape

from sets import sets
from signs import back
from truth import km

URL = "https://mesonet.agron.iastate.edu/geojson/sbw.geojson"


def minute(r):
    return dt.datetime.fromtimestamp(r["zero"], dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def warnings(Q, out):
    os.makedirs(out, exist_ok=True)
    for m in sorted({minute(r) for r, *_ in Q}):
        f = f"{out}/{m.replace(':', '')}.json"
        if os.path.exists(f):
            continue
        for k in range(4):
            g = requests.get(URL, params={"ts": m}, timeout=90)
            if g.status_code == 200:
                w = [dict(begin=q["properties"]["polygon_begin"], end=q["properties"]["polygon_end"], area=q["geometry"]) for q in g.json()["features"] if q["properties"]["phenomena"] == "TO" and q["properties"]["significance"] == "W"]
                json.dump(w, open(f, "w"))
                break
            time.sleep(10 * (k + 1))
        time.sleep(1)


def table(Q, folder, tracts):
    T = np.genfromtxt(tracts, delimiter=",", skip_header=1, usecols=(3, 4, 5), encoding="utf-8-sig")
    rows = []
    for r, own, ot in Q:
        W = [shape(q["area"]) for q in json.load(open(f"{folder}/{minute(r).replace(':', '')}.json"))]
        for s in [own, *ot]:
            t = np.arange(0, 1801, 300)
            la, lo = back(r["site"], s["x"] + r["u"] * t, s["y"] + r["v"] * t)
            k = np.abs(T[:, 1] - la[0]) < 2
            d = km(la[:, None], lo[:, None], T[k, 1], T[k, 2]) <= 10
            rows.append(dict(set=r["n"], name=f"{r['site']}-{int(r['zero'])}-{s['x']:.0f}-{s['y']:.0f}", people=float(np.median(d @ T[k, 0])), warned=bool(any(shapely.contains_xy(w, lo[0], la[0]) for w in W))))
    return pd.DataFrame(rows)


if __name__ == "__main__":
    what, folder, w = sys.argv[1:4]
    f = sys.argv[4 if what == "warnings" else 6 :]
    Q, _ = sets(folder, dict(zip(*pd.read_csv(f[0])[["n", "eye"]].values.T)) if f else None)
    if what == "warnings":
        warnings(Q, w)
    else:
        table(Q, w, sys.argv[4]).to_parquet(sys.argv[5])
