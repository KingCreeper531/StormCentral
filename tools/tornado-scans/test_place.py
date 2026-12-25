"""python test_place.py: an invented rotation at a known place in a storm's picture; is it found there, and nothing where there is none?"""
import numpy as np

import place_read as P

for az0, far in ((40, 35000), (200, 80000), (310, 130000)):
    km = (far - 30000) / 1000 + (np.arange(240) + 0.5) * 0.25
    az = np.radians(az0 - 30 + (np.arange(120) + 0.5) * 0.5)
    e, n = np.sin(az)[:, None] * km - np.sin(np.radians(az0)) * far / 1000, np.cos(az)[:, None] * km - np.cos(np.radians(az0)) * far / 1000
    for ce, cn, top in ((4.0, -6.0, 25.0), (-7.0, 3.0, 25.0), (0.0, 0.0, 0.0)):
        # Cyclonic wind around the middle, seen along the beam, on a mean wind of 12 m/s.
        r = np.maximum(np.hypot(e - ce, n - cn), 0.05)
        w = top * np.where(r < 1.5, r / 1.5, 1.5 / r)
        ue, un = 12 - w * (n - cn) / r, w * (e - ce) / r
        v = ue * np.sin(az)[:, None] + un * np.cos(az)[:, None]
        x = np.full((14, 120, 240), 40.0, np.float32)
        x[2] = x[3] = v
        got = P.rotations(x, az0, far)
        print(az0, far // 1000, "km, put in at", (ce, cn), top, "→", got[:2])
        assert (not got) if not top else (np.hypot(got[0][0] - ce, got[0][1] - cn) < 1 and abs(got[0][3] - top) < 9 and len(got) <= 2)
print("fine")
