"""python pictures.py <labelled.parquet> <out.png> [seed]: ten found circulations, reflectivity, velocity and shear side by side."""
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from concurrent.futures import ThreadPoolExecutor

import level2
import recipe as T
from run import metres

d = pd.read_parquet(sys.argv[1])
seed = int(sys.argv[3]) if len(sys.argv) > 3 else 1
a = d[d.src == "auto"]
tor = d[(d.src == "report") & (d.rkind == 0)]
pick = pd.concat([tor.sample(6, random_state=seed), a[a.y == 0].sort_values("shear").iloc[[-1, -40, len(a) // 2, len(a) // 5]]])
with ThreadPoolExecutor(5) as ex:
    scans = list(ex.map(lambda k: level2.lowest(k)[0][0], pick.key))
fig, ax = plt.subplots(5, 6, figsize=(19, 16), layout="constrained")
for n, (r, s) in enumerate(zip(pick.itertuples(), scans)):
    w = T.prepare(s)
    x, y = metres(s["lat"], s["lon"], r.lat, r.lon)
    e = np.arange(-15000, 15001, 100.0)
    X, Y = np.meshgrid(x + e, y + e)
    R, A = np.hypot(X, Y), np.degrees(np.arctan2(X, Y)) % 360
    i, g = (A / 360 * w["naz"]).astype(int) % w["naz"], np.clip(np.round((R - T.R0) / T.DR).astype(int), 0, T.NG - 1)
    for k, (f, c, lo, hi, m) in enumerate((("REF", "turbo", 0, 70, 1), ("raw", "RdYlGn_r", -40, 40, 1), ("shear", "RdBu_r", -20, 20, 1000))):
        p = ax[n // 2, n % 2 * 3 + k]
        im = p.imshow(np.where(R < T.R0, np.nan, w[f][i, g] * m), origin="lower", extent=(-15, 15, -15, 15), cmap=c, vmin=lo, vmax=hi, interpolation="nearest")
        p.add_patch(plt.Circle((0, 0), 2.5, fill=False, color="k", lw=1.5))
        p.set_xticks([]); p.set_yticks([])
        p.set_title((f"{r.key[16:35]} {'TORNADO' if r.y == 1 else 'none'}", f"m/s, {np.hypot(x, y) / 1000:.0f} km from radar", f"shear {r.shear * 1000:.1f} per 1000 s")[k], fontsize=9)
fig.savefig(sys.argv[2], dpi=75)
