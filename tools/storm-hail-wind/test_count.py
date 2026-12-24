"""python test_count.py: small cases with a known answer, and marks() against the tornado proof's own judge."""
import os
import sys

import numpy as np

import count as C
import reports as R

sys.path.insert(0, os.path.join(R.HERE, "../tornado-proof"))
import judge as J  # noqa: E402

none = np.zeros(0)


def run(t, lat, lon, track, score, level=0.5, hold=3600.0, rt=none, first=None, east=None):
    z = np.zeros(len(t))
    k = int(max(track)) + 1
    found = np.zeros(len(rt), np.int8)
    b, r = C.marks(np.array(t, float), np.array(lat, float), np.array(lon, float), z if east is None else np.array(east, float), z, np.array(track), np.array(score, float), level, hold, np.array(rt, float), np.zeros(k, int) if first is None else np.array(first), found)
    return b.tolist(), r.tolist(), found.tolist()


assert run([0, 600, 3700], [40] * 3, [-100] * 3, [0] * 3, [1] * 3)[0] == [0, 2]  # one storm: again after the hour
assert run([0, 600], [40, 40.05], [-100] * 2, [0, 1], [1, 1])[0] == [0]  # another number 5.6 km away: the same mark
assert run([0, 600], [40, 40.2], [-100] * 2, [0, 1], [1, 1])[0] == [0, 1]  # 22 km: another one
assert run([0, 1000], [40, 40], [-100, -100 + 20 / 85.2], [0, 1], [1, 1], east=[20, 20])[0] == [0]  # moved on with 20 m/s
assert run([0], [40], [-100], [0], [1], rt=[0], first=[0])[1] == [False]  # a report at this moment isn't ahead
assert run([0], [40], [-100], [0], [1], rt=[3600], first=[0])[1:] == ([True], [1])
assert run([0], [40], [-100], [0], [1], rt=[3601], first=[0])[1] == [False]
assert run([0, 600], [40, 40.05], [-100] * 2, [0, 1], [1, 1], rt=[300, 900], first=[0, 0])[1:] == ([True], [0, 1])  # the joined storm's, once it has joined
r = np.random.default_rng(0)
J.HOLDS = 3600
for _ in range(20):
    n = 400
    t = np.sort(r.integers(0, 90, n) * 240.0)
    la, lo, e, s, k = r.uniform(38, 40, n), r.uniform(-100, -98, n), r.normal(10, 5, n), r.random(n), r.integers(0, 40, n)
    b, _ = C.marks(t, la, lo, e, e / 2, k, s, 0.7, 3600.0, none, np.zeros(40, int), np.zeros(0, np.int8))
    a = J.marks((t, la, lo, e, e / 2, s, [str(x) for x in k]), 0.7)
    assert a == b.tolist(), (len(a), len(b))
print("fine")
