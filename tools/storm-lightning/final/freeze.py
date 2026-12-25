"""
The one frozen version: "all" of learn.py, same inputs, settings and share of rows.  python freeze.py <tables>

Only the days differ: it learns from no day within 3 days of a check day, or the same storm could be on both sides. → model.txt, curves.json
"""
import datetime as dt
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pyarrow.parquet as pq
from sklearn.isotonic import IsotonicRegression

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import learn as L  # noqa: E402  (first: grids_at brings a folder with another learn.py)
import grids_at as G  # noqa: E402

read = lambda f: open(f"{HERE}/../{f}").read().split()

if __name__ == "__main__":
    tables, date = sys.argv[1], dt.date.fromisoformat
    check = [date(d) for d in read("check-days.txt")]
    days = [d for d in read("learn-days.txt") if min(abs((date(d) - c).days) for c in check) > 3]
    open(f"{HERE}/learned-from.txt", "w").write("\n".join(days) + "\n")
    days = [d for d in days if pq.read_metadata(f"{tables}/{d}.parquet").num_rows]
    warm = lambda d: "04" <= d[5:7] <= "09"
    free = [d for d in G.R.free() if d >= "2022-08-01"]
    w = {k: sum(warm(d) == k for d in free) / sum(warm(d) == k for d in days) for k in (True, False)}
    names = [c for c in pq.read_schema(f"{tables}/{days[0]}.parquet").names if c.startswith(L.IDEAS["all"])]
    x, y, z, own, top, known = [], [], [], [], [], []
    for d in days:
        t = pq.read_table(f"{tables}/{d}.parquet")
        s = t.column("_y30").to_numpy()
        k = np.flatnonzero(s | (np.random.default_rng(int(d.replace("-", ""))).random(len(s)) < L.SHARE))
        x.append(np.stack([t.column(c).to_numpy()[k].astype(np.float32) if c in t.column_names else np.full(len(k), np.nan, np.float32) for c in names], 1))
        y.append(s[k])
        z.append(np.where(s[k], 1, 1 / L.SHARE) * w[warm(d)])
        for a, c in ((own, "_own"), (top, "_top"), (known, "_known")):
            a.append(t.column(c).to_numpy()[k])
    x, y, z, own, top, known = (np.concatenate(a) for a in (x, y, z, own, top, known))
    lgb.train(L.PARAMS, lgb.Dataset(x, y.astype(np.float32), weight=z, feature_name=names), L.TREES).save_model(f"{HERE}/model.txt")
    curves = {}
    for n, v in (("noaa", own), ("noaatop", top)):
        i = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(v, y, sample_weight=z)
        curves[n] = {"said": i.X_thresholds_.tolist(), "came": i.y_thresholds_.tolist()}
    curves["rule"] = [float(np.average(y[known == k], weights=z[known == k])) for k in (False, True)]
    json.dump(curves, open(f"{HERE}/curves.json", "w"), indent=1)
    print(len(days), "days", x.shape, "rule", curves["rule"])
