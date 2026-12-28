"""The app's words for every block.  python way.py <folder> <folder of the first count> <way.mjs> learn|test  -> <folder>/way-<half>.json. No lightning is read here."""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../storm-over-you"))
import replay as R

PAGES, PHONES, WARM, BLOCK, STEP = 4000, 1000, 90, 120, 15


def one(b):
    t = pd.Timestamp(b["t"])
    looks = pd.date_range(t - pd.Timedelta(minutes=WARM), t + pd.Timedelta(minutes=BLOCK - STEP), freq=f"{STEP}min")
    d = R.ATTR(b["day"])
    ms = lambda x: int((x - pd.Timestamp("1970-01-01")).total_seconds() * 1000)
    rows = []
    for x in looks:
        q = d[(d.valid <= x - pd.Timedelta(minutes=R.LATE)) & (d.valid > x - pd.Timedelta(minutes=45))]
        q = q[q.valid == q.groupby("nexrad").valid.transform("max")]
        rows.append(dict(now=ms(x), rows=q.assign(valid=q.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records")))
    with tempfile.TemporaryDirectory() as f:
        json.dump(dict(looks=rows, phones=P[:PHONES].tolist(), pages=P[:PAGES].tolist(), middle=(WARM + BLOCK // 2) // STEP, **{"from": WARM // STEP}), open(f"{f}/i", "w"), default=str)
        subprocess.run(["node", APP, f"{f}/i", f"{f}/o"], check=True)
        o = json.load(open(f"{f}/o"))
    return dict(b, **o)


if __name__ == "__main__":
    F, R.F, APP, half = sys.argv[1:5]
    P = R.places()
    B = [b for b in json.load(open(f"{F}/blocks.json")) if b["half"] == half and os.path.exists(f"{R.F}/attr/{b['day']}.csv.gz")]
    with Pool(4) as p:
        out = p.map(one, B, chunksize=1)
    json.dump(dict(places=P[:PAGES].tolist(), blocks=out), open(f"{F}/way-{half}.json", "w"))
    print(len(out), "blocks;", sum(len(b["told"]) for b in out), "notifications,", sum(len(b["lines"]) for b in out), "lines")
