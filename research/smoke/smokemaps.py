"""Step 1: HRRR's smoke at 18 UTC every day, May to September. Only smoke; no storms."""
import sys, datetime as dt, numpy as np
from concurrent.futures import ProcessPoolExecutor
from common import *

W = {"col": "COLMD:entire atm", "sfc": "MASSDEN:8 m"}


def one(d):
    f = hrrr(dt.datetime(d.year, d.month, d.day, 18), W) or {}
    return [block(f[k]) if k in f else np.full((NY, NX), np.nan, "f4") for k in W]


if __name__ == "__main__":
    os.makedirs(WORK, exist_ok=True)
    D = list(days())
    with ProcessPoolExecutor(4) as p:
        r = np.array(list(p.map(one, D, chunksize=8)))
    np.savez_compressed(f"{WORK}/smokemaps.npz", days=np.array([str(d) for d in D]),
                        col=r[:, 0] * 1e6, sfc=r[:, 1] * 1e9)     # mg/m2 and ug/m3
    print(r.shape, "missing", np.isnan(r[:, 0, 60, 120]).sum())
