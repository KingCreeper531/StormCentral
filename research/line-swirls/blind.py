"""
Wind pictures for a reader who doesn't know which place had the tornado: the 100 and one fake for each, mixed (seed 7).

  python blind.py <swirl folder> <out folder>      sheets of 12 pairs (echo left, wind right) and key.csv, not for the reader
"""
import glob
import os
import random
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

if __name__ == "__main__":
    src, out = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    P = []
    for f in sorted(glob.glob(f"{src}/*.npz")):
        z = np.load(f)
        P += [(os.path.basename(f)[:4], i) for i in (0, 1) if f"v{i}" in z]
    random.Random(7).shuffle(P)
    open(f"{out}/key.csv", "w").write("picture,n,spot\n" + "".join(f"{k},{n},{i}\n" for k, (n, i) in enumerate(P)))
    e = (-15.1, 15.1, -15.1, 15.1)
    for s in range(0, len(P), 12):
        f, ax = plt.subplots(4, 6, figsize=(18, 12.3))
        for a in ax.flat:
            a.axis("off")
        for k, (n, i) in enumerate(P[s : s + 12]):
            z = np.load(f"{src}/{n}.npz")
            a, b = ax[k // 3, 2 * (k % 3)], ax[k // 3, 2 * (k % 3) + 1]
            if f"z{i}" in z:
                a.imshow(z[f"z{i}"], origin="lower", extent=e, cmap="turbo", vmin=0, vmax=65, interpolation="nearest")
            v = z[f"v{i}"]
            # The line's own wind along the beam is taken out, or a couplet hides in it.
            b.imshow(v - np.nanmedian(v), origin="lower", extent=e, cmap="RdYlGn_r", vmin=-25, vmax=25, interpolation="nearest")
            g = -z[f"g{i}"] / np.hypot(*z[f"g{i}"])
            b.annotate("", xy=(11 * g[0] + 3 * g[0], 11 * g[1] + 3 * g[1]), xytext=(11 * g[0], 11 * g[1]), arrowprops=dict(arrowstyle="->", lw=2))
            for q in (a, b):
                q.add_patch(plt.Circle((0, 0), 6, fill=False, ec="k", lw=1.2))
            a.set_title(str(s + k), fontsize=14, loc="left", pad=2)
        f.subplots_adjust(0.003, 0.003, 0.997, 0.975, 0.01, 0.07)
        f.savefig(f"{out}/{s:03d}.png", dpi=72)
        plt.close(f)
    print(len(P))
