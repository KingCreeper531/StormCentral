"""Is NOAA behind only because its grid was missing or late?  python there.py <tables> <chances>  – judge.py's A for the times with a grid."""
import glob
import os
import sys

import numpy as np
import pandas as pd

import gain as N
import grids_at as G

C = N.C
folder, out = sys.argv[1:3]
days = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{out}/2*.parquet"))
warm = np.array(["04" <= d[5:7] <= "09" for d in days])
free = np.array(["04" <= d[5:7] <= "09" for d in G.R.free() if d >= "2022-08-01"])
w = np.where(warm, free.sum() / warm.sum(), (~free).sum() / (~warm).sum())
W, grid = C.draws(days) * w[:, None], np.unique(np.r_[np.linspace(0.005, 0.1, 40), np.linspace(0.1, 0.95, 60)])
n, base, all_, lost = np.zeros((2, len(grid), len(days))), np.zeros((2, len(days))), np.zeros(len(days)), np.zeros(len(days))
for i, d in enumerate(days):
    q, there = pd.read_parquet(f"{out}/{d}.parquet"), pd.read_parquet(f"{folder}/{d}.parquet", columns=["c_there"]).c_there.to_numpy() > 0
    first = (q._y30 & ~q._before).to_numpy()
    lost[i], q, first = first[~there].sum(), q[there], first[there]
    b, all_[i] = q._top.to_numpy() >= 50, first.sum()
    base[:, i] = b.sum(), (b & first).sum()
    for k, m in enumerate((np.ones(len(q), bool), first)):
        n[k, :, i] = np.histogram(q["all"].to_numpy()[m], np.r_[-1, grid, 9])[0][::-1].cumsum()[::-1][1:]
x = C.at_marks(n, w, base[0] @ w)[0][1]
r = lambda v: f"{100 * (v @ w) / (all_ @ w):.1f} [{', '.join(f'{100 * u:.1f}' for u in C.between((v @ W) / (all_ @ W)))}]"
print(f"first strokes at times without a grid: {100 * (lost @ w) / ((lost + all_) @ w):.1f} of 100. With one: NOAA {r(base[1])}, all three {r(x)}, more {r(x - base[1])}")
