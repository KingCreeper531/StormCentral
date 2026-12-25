"""The frozen version's chances for days whose tables look.py made, in the form judge.py counts:  python score.py <tables> <out> <list of days>"""
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import grids_at as G  # noqa: E402

if __name__ == "__main__":
    tables, out, days = sys.argv[1], sys.argv[2], open(sys.argv[3]).read().split()
    G.R.allowed(days)
    os.makedirs(out, exist_ok=True)
    b, c = lgb.Booster(model_file=f"{HERE}/model.txt"), json.load(open(f"{HERE}/curves.json"))
    for d in days:
        t = pq.read_table(f"{tables}/{d}.parquet")
        if not t.num_rows:
            print(d, "nothing near anywhere: no places to score")
            continue
        v = np.stack([t.column(n).to_numpy().astype(np.float32) if n in t.column_names else np.full(t.num_rows, np.nan, np.float32) for n in b.feature_name()], 1)
        o = {n: t.column(n).to_numpy() for n in ("_k", "_place", "_known", "_before", "_y30", "_y60", "_top", "_own")}
        o["all"] = b.predict(v)
        o |= {n: np.interp(o[k], c[n]["said"], c[n]["came"]) for n, k in (("noaa", "_own"), ("noaatop", "_top"))}
        o["rule"] = np.where(o["_known"], c["rule"][1], c["rule"][0])
        pd.DataFrame(o).to_parquet(f"{out}/{d}.parquet")
