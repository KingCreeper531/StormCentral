"""
The same count at one level fixed beforehand, not matched on the days counted:  python fixed.py level <chances> | count <tables> <chances>

"level": the chance at which the frozen version's out-of-fold twin covers the ground of NOAA's 50% on the open days → level.json.
"""
import glob
import json
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import gain as N  # noqa: E402
import grids_at as G  # noqa: E402

C, warm = N.C, lambda d: "04" <= d[5:7] <= "09"
how, out = sys.argv[1], sys.argv[-1]
days = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{out}/2*.parquet"))
free = [d for d in G.R.free() if d >= "2022-08-01"]
w = np.array([sum(warm(f) == warm(d) for f in free) / sum(warm(e) == warm(d) for e in days) for d in days])
q = [pd.read_parquet(f"{out}/{d}.parquet", columns=["all", "_top", "_y30", "_before"]) for d in days]
if how == "level":
    v, z = np.concatenate([x["all"] for x in q]), np.concatenate([np.full(len(x), a) for x, a in zip(q, w)])
    goal, o = sum(a * (x._top >= 50).sum() for x, a in zip(q, w)), np.argsort(-v)
    level = float(v[o][np.searchsorted(np.cumsum(z[o]), goal)])
    json.dump({"level": round(level, 3)}, open(f"{HERE}/level.json", "w"))
    print("level", level)
else:
    level = json.load(open(f"{HERE}/level.json"))["level"]
    n = np.array([[f((x["all"] >= level).to_numpy(), (x._y30 & ~x._before).to_numpy(), (x._top >= 50).to_numpy()) for f in (lambda a, y, b: a.sum(), lambda a, y, b: (a & y).sum(), lambda a, y, b: b.sum(), lambda a, y, b: (b & y).sum())] for x in q], float).T
    first = np.array([(x._y30 & ~x._before).sum() + pd.read_parquet(f"{sys.argv[2]}/{d}.parquet", columns=["_k"]).attrs["outside"][1] for d, x in zip(days, q)], float)
    W = C.draws(days) * w[:, None]
    r = lambda a, b, s=100: f"{s * (a @ w) / (b @ w):.1f} [{', '.join(f'{s * u:.1f}' for u in C.between((a @ W) / (b @ W)))}]"
    print(f"at the fixed level {level}: first strokes seen {r(n[1], first)} of 100, NOAA's 50% {r(n[3], first)}, more {r(n[1] - n[3], first)}; ground {r(n[0], n[2])} of 100 of NOAA's")
