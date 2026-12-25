"""The days, moments and places, drawn by lot: draw.py <cities1000.zip of GeoNames> <out folder>"""
import csv
import datetime as dt
import io
import json
import os
import sys
import zipfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REGIONS = {
    "West": "WA OR CA NV ID UT AZ", "Rockies and High Plains": "MT WY CO NM ND SD NE", "South Plains": "KS OK TX",
    "Midwest": "MN IA MO WI IL IN MI OH KY", "Southeast": "AR LA MS AL GA FL SC NC TN", "Northeast": "VA WV MD DE DC PA NJ NY CT RI MA VT NH ME",
}

if __name__ == "__main__":
    g = np.random.default_rng(20261225)
    free = [d for d in open(f"{HERE}/../tornado-proof/free-days.txt").read().split() if d[:4] in ("2021", "2022")]
    shut = set(open(f"{HERE}/../tornado-early/closed-days.txt").read().split()) | set(open(f"{HERE}/../tornado-ai/closed-days.txt").read().split())
    free = [d for d in free if d not in shut]
    days = g.permutation(sorted(free))[:240]
    # A day runs from 12 to 12 UTC; the hour and a half after the moment stays in it.
    at = [int(dt.datetime.fromisoformat(d + "T12:00+00:00").timestamp()) + int(g.integers(0, 1350)) * 60 for d in days]
    of = {s: r for r, x in REGIONS.items() for s in x.split()}
    rows = csv.reader(io.TextIOWrapper(zipfile.ZipFile(sys.argv[1]).open("cities1000.txt"), "utf8"), delimiter="\t", quoting=csv.QUOTE_NONE)
    towns = sorted({(round(float(r[4]), 4), round(float(r[5]), 4), of[r[10]]) for r in rows if r[8] == "US" and r[10] in of and r[6] == "P" and int(r[14] or 0) >= 1000})
    pick = sorted(g.choice(len(towns), 3000, replace=False))
    json.dump({"moments": [{"day": str(d), "t": t, "set": "AB"[k // 120]} for k, (d, t) in enumerate(zip(days, at))], "places": [towns[k] for k in pick]}, open(f"{sys.argv[2]}/drawn.json", "w"))
    print(len(free), "days to draw from,", len(towns), "places to draw from")
