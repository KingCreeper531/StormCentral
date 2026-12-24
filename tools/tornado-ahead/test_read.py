"""python test_read.py: an artificial vortex has to appear where it was put, turning the right way, with the storm's motion taken out."""
import numpy as np

import read as R

value = lambda b, c: R.RANGES[c][0] + (b.astype(float) - 1) / 254 * (R.RANGES[c][1] - R.RANGES[c][0])
for az, rng, east, north, ahead, right in ((40, 60000, 15, 10, 6, -4), (200, 90000, -5, 12, -8, 5), (355, 45000, 0.2, 0, 3, 3)):
    speed = np.hypot(east, north)
    ue, un = (east / speed, north / speed) if speed > 1 else (0.0, 1.0)
    a = np.radians(az - 30 + (np.arange(120) + 0.5) * 0.5)[:, None]
    r = (rng / 1000 - 30 + (np.arange(240) + 0.5) * 0.25)[None, :]
    e, n = r * np.sin(a), r * np.cos(a)
    e0 = rng / 1000 * np.sin(np.radians(az)) + ahead * ue + right * un
    n0 = rng / 1000 * np.cos(np.radians(az)) + ahead * un - right * ue
    d = np.maximum(np.hypot(e - e0, n - n0), 1e-6)
    v = 25 * np.minimum(d / 1.5, 1.5 / d)  # turning against the clock
    we, wn = east - v * (n - n0) / d, north + v * (e - e0) / d
    x = np.full((14, 120, 240), np.nan, np.float32)
    x[0:2], x[2:4], x[6:8] = 40, we * np.sin(a) + wn * np.cos(a), 0.98
    b = R.square(x, az, rng, east, north)
    for c in (2, 3):
        i, j = (q.mean() for q in np.nonzero(b[c] > 0.7 * b[c].max() + 0.3 * np.median(b[c][b[c] > 0])))  # the middle of the core: it turns evenly inside
        up, side = R.N * R.STEP / 2 - (i + 0.5) * R.STEP, (j + 0.5) * R.STEP - R.N * R.STEP / 2
        assert np.hypot(up - ahead, side - right) < 0.8, (up, side, ahead, right)
        assert value(b[c], c).max() > 8
    far = b[1][(b[1] > 0) & (b[2] > 0)]
    assert abs(np.median(value(far, 1))) < 3, np.median(value(far, 1))  # nothing left of the motion
print("all right")
