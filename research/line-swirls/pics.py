"""
60 swirls to look at without knowing which is the tornado's (PLAN.md): wind (left) and echo (right) at zero, 30 km wide.

  python pics.py <out folder of sets.py> <eye.csv> <folder>
"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import level2 as L
import lines as N
import swirl as S
from sets import sets


def one(a):
    r, s = a
    z = r["zero"]
    c = [c for k in N.volumes(r["site"], z - 420, z + 5).values() for c in L.volume(L.fetch(k) or b"", 0, 180.1, want=("REF", "VEL"), top=0.75) if abs(c["t"] - z) < 2 and "VEL" in c]
    c = c[0]
    q = S.sector(c, s["x"], s["y"], 25)
    d = dict(az=np.degrees(q[0]) % 360, VEL=q[2], VEL_r=q[1])
    v = N.grid(d, "VEL", 15, s["x"], s["y"], 0.25)
    e = N.grid(c, "REF", 15, s["x"], s["y"], 0.25) if "REF" in c else np.full_like(v, np.nan)
    return v, e, np.arctan2(s["x"], s["y"])


if __name__ == "__main__":
    src, eye, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    Q, _ = sets(src, dict(zip(*pd.read_csv(eye)[["n", "eye"]].values.T)))
    rnd = np.random.default_rng(7)
    k = rnd.permutation(len(Q))
    P = [(Q[i][0], Q[i][1], True) for i in k[:30]] + [(Q[i][0], Q[i][2][rnd.integers(len(Q[i][2]))], False) for i in k[30:60]]
    P = [P[i] for i in rnd.permutation(60)]
    json.dump([dict(k=i, n=r["n"], x=s["x"], y=s["y"], tor=t) for i, (r, s, t) in enumerate(P)], open(f"{out}/key.json", "w"))
    with ThreadPoolExecutor(4) as ex:
        G = list(ex.map(one, [(r, s) for r, s, _ in P]))
    for b in range(0, 60, 6):
        f, ax = plt.subplots(3, 4, figsize=(16, 12.4))
        for i, (v, e, a) in enumerate(G[b : b + 6]):
            for x, g, cm, lo, hi in ((ax.flat[2 * i], v - np.nanmedian(v), "RdYlGn_r", -25, 25), (ax.flat[2 * i + 1], e, "turbo", 0, 65)):
                x.imshow(g, origin="lower", extent=(-15, 15, -15, 15), cmap=cm, vmin=lo, vmax=hi, interpolation="nearest")
                x.plot(0, 0, "o", ms=26, mfc="none", mec="k", mew=1.5)
                x.arrow(-12 * 1, -12, 4 * np.sin(a), 4 * np.cos(a), width=0.25, color="k")
                x.set_title(f"{b + i} {'wind' if x is ax.flat[2 * i] else 'echo'}", fontsize=14, pad=2)
                x.axis("off")
        f.subplots_adjust(0.005, 0.005, 0.995, 0.97, 0.02, 0.07)
        f.savefig(f"{out}/{b:02d}.png", dpi=75)
        plt.close(f)
