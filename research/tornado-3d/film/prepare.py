"""The measured funnel for the renderer (height, radius, axis east, axis north) and open places to stand 1.5 miles away. prepare.py folder data shape.txt"""
import sys
import numpy as np
D, G, OUT = sys.argv[1:4]
m = np.load(D + "/meas.npz")["175"][1]; foot = np.median(np.load(D + "/foot175.npy"), 0); cam = np.load(D + "/cam0.npy")[:2] - foot
az = np.arctan2(*-cam); right = np.array([np.cos(az), -np.sin(az)]); m = m[np.argsort(m[:, 0])]
np.savetxt(OUT, np.c_[m[:, 0], m[:, 1] / 2, np.outer(m[:, 2], right)], fmt="%.2f"); print("real camera at", cam.round(), "looking", np.degrees(az) % 360)
top = np.fromfile(G + "/top.hgt", np.float32).reshape(4096, 4096); H = np.fromfile(G + "/near.hgt", np.float32).reshape(1024, 1024)
bare = lambda x, y: H[int((4096 - y) / 8), int((x + 4096) / 8)]
best = []
for d in np.arange(2250, 2600, 25):
    for b in np.arange(-10, 60, .5):
        c = d * np.array([np.sin(np.radians(b)), np.cos(np.radians(b))]); z = bare(*c) + 1.7; free, block = 0, 0
        for a in (-20, -14, -8, -3, 0, 3, 8, 14, 20):
            v = -c / d; k, s = np.cos(np.radians(a)), np.sin(np.radians(a)); v = np.array([v[0] * k - v[1] * s, v[0] * s + v[1] * k]); q = np.arange(8, 2300, 6); P = c + q[:, None] * v; i, j = ((P[:, 0] + 4096) / 2).astype(int), ((4096 - P[:, 1]) / 2).astype(int)
            t = top[j, i]; e = np.degrees(np.arctan2(t + H[j // 4, i // 4] - z, q)); block += max(e.max(), 0) * (3 if abs(a) < 5 else 1); hitq = np.flatnonzero(t > 1); free += min(q[hitq[0]] if len(hitq) else 900, 900)
        best.append((free / 9 - 90 * block / 13, d, b, *c, z, free / 9, block / 13))
for r in sorted(best, reverse=True)[:400:40]: print("dist %.0f bearing %.1f at %.0f %.0f z %.1f: open for %.0f m, things reach %.1f deg" % r[1:])
