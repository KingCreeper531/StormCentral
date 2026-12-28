"""python today.py <folder with city/*.csv.gz> <today.mjs>"""
import glob
import json
import subprocess
import sys
import tempfile
from multiprocessing import Pool

import pandas as pd

EVERY = [int(x) for x in sys.argv[3:]] or (15, 2)
P = [dict(id="a", name="Boston, MA", lat=42.36, lon=-71.06), dict(id="b", name="Buffalo, NY", lat=42.89, lon=-78.88), dict(id="c", name="Seattle, WA", lat=47.61, lon=-122.33)]
ms = lambda s: int((pd.Timestamp(s) - pd.Timestamp("1970-01-01")).total_seconds() * 1000)


def run(job):
    (a, b), every = job
    d = pd.concat([pd.read_csv(f, dtype=dict(VALID=str), keep_default_na=False) for f in glob.glob(f"{sys.argv[1]}/{a}-*.csv.gz")]).drop_duplicates()
    d.columns = [c.lower() for c in d.columns]
    d = d.rename(columns=dict(maz_dbz_h="max_dbz_height"))
    near = pd.concat([d[(d.lat - p["lat"]).abs().lt(2.4) & (d.lon - p["lon"]).abs().lt(3.6)] for p in P]).drop_duplicates().sort_values("valid")
    near["valid"] = pd.to_datetime(near.valid, format="%Y%m%d%H%M").dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump(dict(places=P, rows=near.to_dict("records"), every=every, **{"from": ms(a), "to": ms(b)}), f)
        f.flush()
        return [dict(x, every=every) for x in json.loads(subprocess.run(["node", sys.argv[2], f.name], check=True, capture_output=True, text=True).stdout)]


with Pool(4) as pool:
    got = sum(pool.map(run, [(m, e) for e in EVERY for m in (("2021-01-01", "2021-03-01"), ("2021-12-01", "2022-03-01"), ("2022-12-01", "2023-01-01"))], chunksize=1), [])
g = pd.DataFrame(got)
g["month"], g["day"] = g.t.str[:7], g.t.str[:10]
for every, h in g.groupby("every"):
    print(f"\na look every {every} minutes: notifications (days with one)")
    x = h.groupby(["place", "month"]).agg(n=("t", "size"), d=("day", "nunique"))
    print((x.n.astype(str) + " (" + x.d.astype(str) + ")").unstack().fillna("0 (0)").to_string())
    print("  a month on average:", {p: round(len(q) / 6, 1) for p, q in h.groupby("place")}, "| most in one day:", h.groupby(["place", "day"]).size().groupby("place").max().to_dict())
    print("  by title:", h.groupby(["place", "title"]).size().unstack().fillna(0).astype(int).to_dict("index"))
g.to_json(f"{sys.argv[1]}/notified.json", orient="records")
