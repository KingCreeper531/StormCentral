"""python test_wider.py: the marks of wider.py against the judge's own, and its geometry."""
import math

import numpy as np

import judge as J
import wider as W

r = np.random.default_rng(3)
for _ in range(60):
    n = 300
    t = np.sort(r.uniform(0, 20000, n))
    q = (t, r.uniform(35, 36.5, n), r.uniform(-98, -96, n), r.uniform(-5, 25, n), r.uniform(-5, 25, n), r.uniform(0, 1, n), [str(x) if x else "" for x in r.integers(0, 25, n)])
    o = np.argsort(r.uniform(0, 20000, 400))
    points = np.sort(r.uniform(0, 20000, 400)), r.uniform(35, 36.5, 400), r.uniform(-98, -96, 400), r.integers(0, 30, 400)
    for h in (0.2, 0.7, 0.95):
        a = W.marks(q, h, "point", None)
        assert [i for i, _ in a] == J.marks(q, h)
        # No line anywhere: every kind is the judge's mark.
        assert all(W.marks(q, h, k, lambda *x: None) == a for k in W.KINDS)
        assert all(W.right(q, i, f, points) == J.right(q, i, points) for i, f in a)
        # Inside a bigger mark lies the smaller one.
        for k in W.KINDS[1:]:
            for i, f in W.marks(q, h, k, lambda *x: (0.6, 0.8)):
                assert set(J.right(q, i, points)) <= set(W.right(q, i, f, points))

f = W.form("along", (1.0, 0.0))
assert np.allclose(W.off(np.array([0, 25, 35, 0, 30.0]), np.array([0, 0, 0, 9, 10.0]), f), [0, 0, 10, 9, math.hypot(5, 10)])
assert np.allclose(W.off(np.array([0.0]), np.array([20.0]), W.form("across", (1.0, 0.0))), 0)

one = lambda lat, lon, f: W.ground((np.array([0.0]), np.array([lat]), np.array([lon]), np.array([10.0]), np.array([10.0])), [(0, f)])
p, s, c = W.form("point", None), f, W.form("circle", (1.0, 0.0))
for lat, lon in ((30, -85), (47, -120), (39, -96)):
    assert abs(one(lat, lon, p) / (math.pi * 100 / 2) - 1) < 1e-6
    assert abs(one(lat, lon, s) / (W.AREA / 2) - 1) < 0.02, one(lat, lon, s)
    assert abs(one(lat, lon, c) / (W.AREA / 2) - 1) < 1e-6
two = (np.zeros(2), np.array([39.0, 39.0]), np.array([-96.0, -96.0]), np.zeros(2), np.zeros(2))
assert abs(W.ground(two, [(0, s), (1, s)]) / (W.AREA / 2) - 1) < 0.01  # overlaps count once

wet = np.zeros((1750, 3500), bool)
i, j = np.mgrid[0:1750, 0:3500]
x, y = (j - 1700) * 2.2239 * math.cos(math.radians(39)), (800 - i) * 2.2239
u, v = (x + y) / math.sqrt(2), (y - x) / math.sqrt(2)
wet |= (abs(u) <= 90) & (abs(v) <= 12)  # 180 by 24 km, from southwest to northeast
lat, lon = W.LAT0 - 800.5 * W.CELL, W.LON0 + 1700.5 * W.CELL
long, wide, e, n = W.piece(wet, lat, lon)
assert abs(long - 180) < 6 and abs(wide - 24) < 6 and abs(abs(e * n) - 0.5) < 0.02 and e * n > 0, (long, wide, e, n)
assert W.piece(wet, lat + 1, lon - 3) == (0.0, 0.0, 0.0, 0.0)
print("all right")
