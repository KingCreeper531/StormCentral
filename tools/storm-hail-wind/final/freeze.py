"""
The frozen version for wind: idea 6's three parts and the curve that joins them.  python freeze.py <tables> <scores> <model-past> <days read> <version 3 days>

The recipe is the one of the check days. Only the days differ: idea 1's trees learn from all days read, my check days too, but from no
day since August 2025 that lies within 3 days of a closed week or of version 1's public proof days, because the final days are there.
"""
import datetime as dt
import json
import os
import shutil
import sys

import lightgbm as lgb
import numpy as np
from sklearn.linear_model import LogisticRegression

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import check  # noqa: E402
import draw_days  # noqa: E402
import learn as L  # noqa: E402

if __name__ == "__main__":
    tables, scores, past, read, new = sys.argv[1:6]
    date = dt.date.fromisoformat
    spans = json.load(open(f"{HERE}/../../tornado-proof/off-limits.json"))["two_weeks_each"]
    closed = {str(date(a) + dt.timedelta(days=k)) for a, _ in spans for k in range(14)} | set(json.load(open(f"{HERE}/../../tornado-look/used-days.json"))["proof_days"])
    clear = lambda d: d < "2025-08-01" or not any(str(date(d) + dt.timedelta(days=k)) in closed for k in range(-3, 4))
    ds = sorted(d for d in open(read).read().split() if clear(d) and os.path.exists(f"{tables}/{d}.parquet"))
    cols, w = L.names(tables, ds[0]), draw_days.weights(ds)
    got = [L.read(tables, d, cols) for d in ds]
    x, y = np.concatenate([g[0] for g in got]), np.concatenate([g[1][:, 2] <= 60 for g in got])
    z = np.concatenate([g[2] * w[d] for d, g in zip(ds, got)])
    b = lgb.train(L.PARAMS, lgb.Dataset(x, y.astype(np.float32), weight=z, feature_name=cols), L.TREES)
    b.save_model(f"{HERE}/lives.txt")
    shutil.copy(f"{past}/wind.txt", f"{HERE}/past.txt")
    vs = [d for d in open(new).read().split() if clear(d)]
    parts = [check.three(tables, scores, d) for d in vs]
    lr = LogisticRegression(alpha=1e-6).fit(np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts]))
    json.dump({"weights": lr.coef_[0].tolist(), "start": float(lr.intercept_[0])}, open(f"{HERE}/curve.json", "w"), indent=1)
    print(len(ds), "days for the trees,", len(vs), "for the curve", lr.coef_, lr.intercept_)
