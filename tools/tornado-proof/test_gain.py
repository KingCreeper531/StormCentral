"""python test_gain.py: the kinds of right marks, and the level, on made-up storms."""
import numpy as np

import gain as G
import judge as J

x = lambda a, b: {"t0": a, "t1": b}
assert G.kind(100, [x(100, 200)]) == "to come" == G.kind(100, [x(50, 90), x(1500, 1600)])
assert G.kind(100, [x(50, 100)]) == "on ground" == G.kind(100, [x(0, 40), x(50, 160)])
assert G.kind(100, [x(0, 99)]) == "over"

r = np.random.default_rng(1)
n = 400
q = (np.sort(r.uniform(0, 80000, n)), r.uniform(33, 40, n), r.uniform(-100, -90, n), np.zeros(n), np.zeros(n), r.permutation(n) / n, [str(k) for k in range(n)])
for goal in (5, 40, 120):
    h = G.level([q], [0], goal)
    s = np.unique(q[5])
    assert len(J.marks(q, h)) <= goal < len(J.marks(q, s[np.searchsorted(s, h) - 1]))
print("all right")
