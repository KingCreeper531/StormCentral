"""
The third line: NOAA's chance only moved along with the storm, nothing learned:  python moved.py <tables> <chances>

The highest MRMS chance within 10 km of where the place's air is now, 0, 10, 20 and 30 minutes upstream; equal ones by the mean 10 minutes
upstream. Asked for by the reader of the frozen version, before a check day was opened. It decides nothing. Places at a moment, not storms.
"""
import glob
import os
import sys

import numpy as np
import pandas as pd

import gain as N
import grids_at as G

C, warm = N.C, lambda d: "04" <= d[5:7] <= "09"
folder, out = sys.argv[1:3]
days = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{out}/2*.parquet"))
free = [d for d in G.R.free() if d >= "2022-08-01"]
w = np.array([sum(warm(f) == warm(d) for f in free) / sum(warm(e) == warm(d) for e in days) for d in days])
W = C.draws(days) * w[:, None]
grids = {"moved": np.arange(1, 100, 0.25), "all": np.unique(np.r_[np.linspace(0.005, 0.1, 40), np.linspace(0.1, 0.95, 60)])}
n, base, every = {t: np.zeros((2, len(g), len(days))) for t, g in grids.items()}, np.zeros((2, len(days))), np.zeros(len(days))
for i, d in enumerate(days):
    q, x = pd.read_parquet(f"{out}/{d}.parquet"), pd.read_parquet(f"{folder}/{d}.parquet")
    first, b = (q._y30 & ~q._before).to_numpy(), q._top.to_numpy() >= 50
    every[i], base[:, i] = first.sum() + x.attrs["outside"][1], (b.sum(), (b & first).sum())
    c = lambda n: np.nan_to_num(x[n].to_numpy(float)) if n in x else np.zeros(len(x))
    s = {"all": q["all"].to_numpy(), "moved": np.max([c(f"c_ch{m}_10") for m in (0, 10, 20, 30)], 0) + 0.001 * c("c_ch10_m10")}
    for t, g in grids.items():
        for k, m in enumerate((np.ones(len(q), bool), first)):
            n[t][k, :, i] = np.histogram(s[t][m], np.r_[-1, g, 999])[0][::-1].cumsum()[::-1][1:]
at = {t: C.at_marks(n[t], w, base[0] @ w)[0][1] for t in grids}
r = lambda v: f"{100 * (v @ w) / (every @ w):.1f} [{', '.join(f'{100 * u:.1f}' for u in C.between((v @ W) / (every @ W)))}]"
print(f"{len(days)} days, same ground, first strokes seen of 100 (places at a moment): the MRMS chance {r(base[1])}; moved along with the storm, nothing learned {r(at['moved'])}; the model {r(at['all'])}, more than the moved chance {r(at['all'] - at['moved'])}")
