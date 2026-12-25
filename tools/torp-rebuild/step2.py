"""
The one repair, step 2 (rule in FAITHFUL.md): where the strongest shear at a report is looked for, and the way of learning.

  python step2.py <anywhere.parquet> <inside.parquet> <trees> <year>
"""
import sys

import numpy as np
import pandas as pd

from learn import auc, on_curve
from settle import WAYS, at_mask, found

if __name__ == "__main__":
    tables = {n: at_mask(pd.read_parquet(f), "0") for n, f in zip(("anywhere", "inside"), sys.argv[1:3])}
    trees, fold = int(sys.argv[3]), int(sys.argv[4])
    points = None
    for reach, x in tables.items():
        y = np.maximum(x.day.str[:4].astype(int), 2012)
        te, tr = x[y == fold].reset_index(drop=True), x[y != fold].reset_index(drop=True)
        n = int(((te.src == "report") & (te.rkind == 0)).sum())
        points = points or n  # the same reports for both; one without a row inside the mask is missed
        for name, learn in WAYS.items():
            for seed in (1, 2):
                m = learn(tr, trees, seed)
                p = m(te)
                a = found(te, p, te.key.nunique())
                q = np.where(te.shear < 0.006, 0, p)
                use = (te.y >= 0).to_numpy()
                c = on_curve(te[use].reset_index(drop=True), q[use])
                top = max(zip(m.f.feature_importances_, m.names))[1]
                print(f"{fold}|{reach}|{name}|{seed}|{a[0] * n / points:.2f}|{auc(te.y[use].to_numpy(float), q[use], np.ones(use.sum())):.4f}|{c['best CSI'][0]}|{c['found where 70 right'][0]}|{c['right where 57 found']}|{c['right where 28 found']}|{top}", flush=True)
