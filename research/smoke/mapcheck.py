"""How far HRRR's smoke map can be trusted, against the satellite's haze. Smoke only, all 918 days, no storms."""
import glob
from common import *
z = np.load(WORK + "/smokemaps.npz")
k = {d: i for i, d in enumerate(z["days"])}
COL = z["col"]
lat, lon = block_ll()
m = (lat > 29) & (lat < 49) & (lon > -105) & (lon < -72)
C, A, Q = [], [], []
for f in glob.glob(WORK + "/aod_*.npz"):
    a = np.load(f)
    for d, x in zip(a["days"], a["aod"]):
        C.append(COL[k[d]][m]); A.append(x[m]); Q.append(np.full(m.sum(), k[d]))
C, A, Q = map(np.concatenate, (C, A, Q))
ok = np.isfinite(A) & np.isfinite(C)
C, A, Q = C[ok], A[ok], Q[ok]
print("places with both", len(C))
for a, b in ((0, 3), (3, 10), (10, 30), (30, 60), (60, 120), (120, 1e9)):
    w = (C >= a) & (C < b)
    print(f"HRRR {a:.0f}-{b:.0f} mg/m2: {w.sum()} places, haze median {np.median(A[w]):.2f}, middle half {np.percentile(A[w], 25):.2f}-{np.percentile(A[w], 75):.2f}, over 0.4: {100 * (A[w] >= .4).mean():.0f}%")
r = []
for q in np.unique(Q):   # days
    w = Q == q
    if (C[w] >= 30).sum() > 200 and (C[w] <= 10).sum() > 200:
        r.append(np.median(A[w][C[w] >= 30]) - np.median(A[w][C[w] <= 10]))
print(f"same day, in smoke minus clean: median {np.median(r):+.2f} on {len(r)} days, hazier in smoke on {100 * np.mean(np.array(r) > 0):.0f}%, by 0.1 or more on {100 * np.mean(np.array(r) > .1):.0f}%")
