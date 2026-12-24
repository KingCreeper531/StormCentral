"""How many areas had a severe report, by their own size. AD_DATA=... python3 sizes.py choose|proof"""
import sys
from final import *
f = sys.argv[1]; R = []
for t, d, _ in files(f):
    lab, n = areas(grid(np.load(f"{S}/{f}-p-final/{t:%Y%m%d%H}.npy", mmap_mode="r")[:, 0]) >= CUT)
    if n:
        ins = {lab[round(r[3]), round(r[2])] for r in reports_between(t + WINDOW[0], t + WINDOW[1])}; size = np.bincount(lab.ravel())
        R += [(size[a] * 324, a in ins) for a in range(1, n + 1)]
R = np.array(R, float)
for lo, hi in ((0, 2e4), (2e4, 4e4), (4e4, 8e4), (8e4, 1.2e5), (1.2e5, 1e9)):
    k = (R[:, 0] >= lo) & (R[:, 0] < hi); print(f"{lo:.0f} to {hi:.0f} km2: {R[k, 1].mean():.2f} of {k.sum()}")
