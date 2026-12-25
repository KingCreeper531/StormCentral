"""python test_visits.py: invented storms past one place."""
import numpy as np
import pandas as pd

import visits as V

T = V.T
P = pd.DataFrame(dict(lat=[35.0], lon=[-97.0], people=[5000.0], km=[50.0]))
V.PLACES = (P, V.cKDTree(T.xyz(P.lat.to_numpy(), P.lon.to_numpy())))
B = 1_600_000_000 // 86400 * 86400 + 43200.0
E = lambda x: -97.0 + x / (T.KM * np.cos(np.radians(35)))


def storm(id, start, x0, speed=0.9, y=0.0, size=1.25, minutes=120, radar="KTLX"):
    """speed in km a minute to the east; x0 km from the place"""
    m = np.arange(0, minutes + 1, 5.0)
    return pd.DataFrame(dict(lon=E(x0 + speed * m), lat=35.0 + y / T.KM, radar=radar, id=id, size=size, t=B + 3600 + (start + m) * 60, km=50.0))


run = lambda *s: V.day(("x", pd.concat(s), B))
a = storm("A", 0, -40)  # over the place at 44, gone (10 km) at 55 min
o = run(a)
assert len(o) == 1 and abs((o.end[0] - B - 3600) / 60 - 55) <= 1 and o.listed[0] and np.isnan(o.wait[0]) and o.kind[0] == "alone"
# A second storm behind it, 70 minutes later: comes at 34 + 70 = 104, so 49 after the end.
o = run(a, storm("B", 70, -40))
assert len(o) == 2 and abs(o.wait[0] - 49) <= 2 and not o.there[0] and np.isnan(o.wait15[0]), o
# On the list already, far away, 2 inches.
o = run(a, storm("B", 0, -103, size=2.0, minutes=180))
assert o.there[0] and abs(o.far[0] - 53.5) < 3 and abs(o.wait15[0] - o.wait[0]) < 1e-9, o
# Small hail behind it doesn't count.
assert np.isnan(run(a, storm("B", 70, -40, size=0.75)).wait[0])
# The same storm with a new number beside the place, or at another radar: slow, dies 6 km past it, goes on 11 km out and swings back.
s = storm("A", 0, -10, speed=0.15, minutes=140)  # goes at 133
new = storm("Z", 150, 13, speed=-0.3, minutes=60, radar="KINX")
o = run(s, new)
assert o.same[0] >= 1 and np.isnan(o.wait[0]), o
# One that ends over the place is told apart.
assert not run(storm("A", 0, -40, minutes=45)).listed[0]
# Two that lie less than ten minutes apart are one visit.
assert len(run(a, storm("B", 28, -40))) == 1
# After more than two hours it's outside; after three nothing.
o = run(a, storm("B", 0 + 21 + 150, -40))
assert abs(o.wait[0] - 150) <= 2, o.wait
# A line from north to south, and a heap.
line = [storm(f"L{i}", 0, -40, y=20.0 * i, size=0.5) for i in (-3, -2, -1, 1, 2, 3)]
assert run(a, *line).kind[0] == "line"
heap = [storm(f"H{i}", 0, -40 + x, y=y, size=0.5) for i, (x, y) in enumerate([(-20, 20), (20, 20), (20, -20), (-20, -20), (0, 35)])]
assert run(a, *heap).kind[0] == "group"
print("fine")
