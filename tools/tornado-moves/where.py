"""Does `end` work where the marks are? The gate's fit for lower and higher chances apart, on the 140 choosing days (ROUNDS.md).  python where.py <measured> <events>"""
import glob
import sys

import numpy as np
import pandas as pd

import measure as M  # noqa: F401  before gate: its folders hold an older judge.py
import gate as G  # isort: skip

folder, events = sys.argv[1:]
d = pd.concat([pd.read_parquet(f).astype({"day": str}) for f in sorted(glob.glob(f"{folder}/*.parquet"))], ignore_index=True)
d = d[d.end.notna()].astype({"end": float})
d["block"] = [pd.Timestamp(x).toordinal() // 5 for x in d.day]
d = G.truth(d, events)
sd = d.end.std()
for lo, hi in ((0.01, 1), (0.01, 0.1), (0.1, 1)):
    q = d[(d.second >= lo) & (d.second < hi)]
    # One scale for all three: an SD of all rows.
    X = np.c_[G.curve(q.second.clip(1e-4, 0.99).to_numpy(float)), (q.end - d.end.mean()) / sd]
    y = q.y.to_numpy(float)
    b = G.fit(X, y, np.ones(len(q)))
    s = np.array([G.fit(X, y, w, b)[-1] for w in G.draws(q.block.to_numpy())])
    print(f"chance {lo} to {hi}: {len(q)} rows, {int(y.sum())} with a tornado, spread of end {q.end.std() / sd:.2f}: {np.exp(b[-1]):.2f} ({np.exp(np.quantile(s, 0.025)):.2f} to {np.exp(np.quantile(s, 0.975)):.2f})")
