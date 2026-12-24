"""
Pictures for the blind reading of real or false swirls, mixed, half tornado swirls and half others.

  python real_pics.py <out folder of sets.py> <eye.csv> <folder of real.py> <picture folder> <key.json> <how many, or all> <seed> [used keys, comma apart] [only.csv: n,i of the swirls allowed]
"""
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from sets import sets

src, eye, real, out, key, many, seed = sys.argv[1:8]
os.makedirs(out, exist_ok=True)
Q, _ = sets(src, dict(zip(*pd.read_csv(eye)[["n", "eye"]].values.T)))
used = {(q["n"], q["x"], q["y"]) for f in (sys.argv[8].split(",") if len(sys.argv) > 8 and sys.argv[8] else []) for q in json.load(open(f))}
only = set(map(tuple, pd.read_csv(sys.argv[9])[["n", "i"]].values)) if len(sys.argv) > 9 else None
A = [(r["n"], i, s["x"], s["y"], i == 0) for r, own, ot in Q for i, s in enumerate([own, *ot]) if (r["n"], s["x"], s["y"]) not in used and (only is None or (r["n"], i) in only)]
rnd = np.random.default_rng(int(seed))
P = []
for t in (True, False):
    q = [a for a in A if a[4] == t]
    P += [q[i] for i in rnd.permutation(len(q))[: len(q) if many == "all" else int(many) // 2]]
P = [P[i] for i in rnd.permutation(len(P))]
json.dump([dict(k=k, n=int(n), i=i, x=x, y=y, tor=t) for k, (n, i, x, y, t) in enumerate(P)], open(key, "w"))
for b in range(0, len(P), 6):
    f, ax = plt.subplots(3, 4, figsize=(16, 12.4))
    for w in ax.flat:
        w.axis("off")
    for m, (n, i, x, y, _) in enumerate(P[b : b + 6]):
        z, a = np.load(f"{real}/{n:04d}.npz"), np.arctan2(x, y)
        v, e = z[f"v{i}"], z[f"e{i}"]
        for w, g, cm, lo, hi, what in ((ax.flat[2 * m], v - np.nanmedian(v), "RdYlGn_r", -25, 25, "wind"), (ax.flat[2 * m + 1], e, "turbo", 0, 65, "echo")):
            w.imshow(g, origin="lower", extent=(-15, 15, -15, 15), cmap=cm, vmin=lo, vmax=hi, interpolation="nearest")
            w.plot(0, 0, "o", ms=26, mfc="none", mec="k", mew=1.5)
            w.arrow(-12, -12, 4 * np.sin(a), 4 * np.cos(a), width=0.25, color="k")
            w.set_title(f"{b + m} {what}", fontsize=14, pad=2)
    f.subplots_adjust(0.005, 0.005, 0.995, 0.97, 0.02, 0.07)
    f.savefig(f"{out}/{b:03d}.png", dpi=75)
    plt.close(f)
