"""Small checks: python3 test_rules.py"""
import numpy as np
import pandas as pd
import shapely

import stats
import tracks

st = np.arange(20)
r = np.array([12, 13, 12, 13, 12, 13, 12, 13, 30, 31, 30, 30, 45, 46, 45, 46, 45, 46, 45, 46.0])
j, a, b, s = tracks.jump(r, st)
assert list(np.flatnonzero(j)) == list(range(6, 20)) and a[8] and a.sum() == 1, (a, s)   # the change at 12 is under 2 sigma after the first one
assert tracks.jump(r / 2 - 6, st)[1].sum() == 0                                          # never above 10 a minute
r2 = np.r_[[12, 13] * 4, 40, 40, 90, 90, 90.0]
assert tracks.jump(r2, np.arange(13))[1].sum() == 1                                      # two within 6 minutes are one
gap = np.r_[st[:8], st[8:] + 3]
assert tracks.jump(r, gap)[1].sum() == 0                                                 # after a hole: no jump until there's history again
# As published, no mean is taken off: a storm growing evenly counts as one jump too. Said in PLAN.md.
assert tracks.jump(np.arange(20) * 3.0 + 20 + np.resize([0, 1], 20), st)[1].sum() == 1
x, y = tracks.lcc([39, 40], [-96, -96])
assert abs(np.hypot(x[1] - x[0], y[1] - y[0]) - 111.2) < 2
# Flashes go to the nearest outline, and only within reach.
o = pd.DataFrame({"t": [1000.0, 1000.0], "x": [np.array([-96, -95.8, -95.8, -96, -96])] * 2, "y": [np.array([39, 39, 39.2, 39.2, 39]), np.array([40, 40, 40.2, 40.2, 40])]})
f = pd.DataFrame({"t": [900.0, 950, 960, 990, 1010], "lat": [39.1, 39.25, 39.6, 40.1, 40.1], "lon": [-95.9] * 5})
assert list(tracks.count(o, f, tracks.outlines(o))) == [2, 1]
# The regression finds a known odds ratio of 2 and leaves 1 alone.
rng = np.random.default_rng(0)
for true in (1.0, 2.0):
    n, k = 1500, 10
    rot, jump = rng.normal(size=(n, k)), rng.random((n, k)) < 0.25
    g = rng.gumbel(size=(n, k)) + rot + np.log(true) * jump
    d = pd.DataFrame({"day": np.repeat(np.arange(n) // 15, k), "block": np.repeat(np.arange(n) // 15, k), "set": np.repeat(np.arange(n), k), "rot": rot.ravel(), "jump": jump.ravel(),
                      "case": (g == g.max(1)[:, None]).astype(int).ravel()})
    q = stats.clogit(d, ["jump", "rot"], 100)
    assert abs(np.log(q["or"] / true)) < 3 * q["se"], q
    print(true, q)
print("fine")
