"""Reflectivity pictures for the reader, 12 on a sheet, the place marked. Only number and picture, nothing about the result.

  python sheets.py <lines folder> <out folder> [all]
"""
import glob
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

if __name__ == "__main__":
    src, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    rows = sorted((json.load(open(f)) for f in glob.glob(f"{src}/*.json")), key=lambda r: r["n"])
    rows = [r for r in rows if os.path.exists(f"{src}/{r['n']:04d}.npz") and (r["line"] or len(sys.argv) > 3)]
    cm = matplotlib.colors.ListedColormap(["#ffffff", "#c9d6e8", "#7fb1e0", "#3fae5a", "#1c7a35", "#f2d229", "#ef8e1d", "#e0261b", "#9c1010", "#c22bd0"])
    nm = matplotlib.colors.BoundaryNorm([-30, 5, 15, 25, 30, 35, 40, 45, 50, 55, 80], 10)
    for s in range(0, len(rows), 12):
        f, ax = plt.subplots(3, 4, figsize=(16, 12.4))
        for a in ax.flat:
            a.axis("off")
        for a, r in zip(ax.flat, rows[s : s + 12]):
            z = np.load(f"{src}/{r['n']:04d}.npz")["z"].astype(float) - 30
            a.imshow(z, origin="lower", extent=(-130.5, 130.5, -130.5, 130.5), cmap=cm, norm=nm, interpolation="nearest")
            a.plot(0, 0, "o", ms=12, mfc="none", mec="k", mew=1.8)
            a.plot([70, 120], [-122, -122], "k", lw=3)
            a.set_title(f"{r['n']}", fontsize=15, pad=2)
        f.subplots_adjust(0.005, 0.005, 0.995, 0.97, 0.01, 0.06)
        f.savefig(f"{out}/{rows[s]['n']:04d}.png", dpi=70)
        plt.close(f)
    print(len(rows), "pictures")
