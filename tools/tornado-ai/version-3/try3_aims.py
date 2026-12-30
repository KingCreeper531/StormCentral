"""
Tries 3 and 4 (TRY-3-4.md): how rotation and hail go on, for the rows of try2_rows.py pack. No outcome is read.
  python try3_aims.py <folder of pack> <rows> <second-rows>[,<another>]      → aims.parquet there, in the order of rows.parquet: r1, r2, h
"""
import os
import sys

import numpy as np
import pandas as pd

folder, rows, second = sys.argv[1:]
m = pd.read_parquet(f"{folder}/rows.parquet", columns=["day", "row", "storm", "t"])
out = np.full((len(m), 3), np.nan)
for day, g in m.groupby("day"):
    d = pd.read_parquet(f"{rows}/{day}.parquet", columns=["storm", "t", "c_posh"])
    f = [f"{q}/{day}.parquet" for q in second.split(",") if os.path.exists(f"{q}/{day}.parquet")]
    assert len(f) == 1, day
    v = pd.read_parquet(f[0], columns=["row", "t_vrot"]).set_index("row").t_vrot.reindex(np.arange(len(d))).to_numpy(float)
    storm, t, hail = d.storm.to_numpy(), d.t.to_numpy(float), d.c_posh.to_numpy(float)
    assert (storm[g.row] == g.storm).all() and (t[g.row] == g.t).all()
    for i, r in zip(g.index, g.row):
        k = np.arange(r + 1, min(r + 12, len(d)))  # rows are sorted by storm and time, every 2 minutes
        k = k[(storm[k] == storm[r])]
        late = t[k] - t[r]
        h = hail[k[late <= 900]]
        h = h[np.isfinite(h) & (h >= 0)]
        if len(h):
            out[i, 2] = min(h.max(), 100) / 100
        if np.isfinite(v[r]):
            n = k[(late <= 720) & np.isfinite(v[k]) & (v[k] != v[r])]
            if len(n):
                out[i, 0] = v[n[0]] - v[r]
            w = v[k[(late >= 720) & (late <= 1080)]]
            if np.isfinite(w).any():
                out[i, 1] = np.nanmax(w) - v[r]
a = pd.DataFrame(out, columns=["r1", "r2", "h"])
a.to_parquet(f"{folder}/aims.parquet", index=False)
print(len(a), "rows; seen, of 100:", (100 * a.notna().mean()).round(1).to_dict())
print(a.describe().round(2).to_string())
