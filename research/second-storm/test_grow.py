"""python test_grow.py: invented storms that grow, go on under a new number, or don't."""
import numpy as np
import pandas as pd

import grow as G

T = G.T
G.PEOPLE = np.full((521, 1203), 20_000.0)
B = 1_600_000_000 // 86400 * 86400 + 43200.0


def storm(id, start, sizes, x0=0.0, y=0.0):
    m = np.arange(len(sizes)) * 5.0
    return pd.DataFrame(dict(lon=-97 + (x0 + 0.9 * m) / (T.KM * np.cos(np.radians(35))), lat=35.0 + y / T.KM, radar="KTLX", id=id, size=sizes, t=B + 3600 + (start + m) * 60, km=50.0))


none = pd.DataFrame(columns=["t", "lat", "lon", "size"])
run = lambda *s, r=none: G.day(("x", pd.concat(s), B, r)).set_index(["storm", "c"])
# 1 inch at 0 to 45 minutes, 1.5 at 50: of ten moments those at 20 to 45 grow within 30 minutes.
o = run(storm("A", 0, [1.0] * 10 + [1.5, 1.0]))
assert abs(o.g15_30[0, 2] - 6 / 11) < 1e-6 and abs(o.g15_15[0, 2] - 3 / 11) < 1e-6 and o.n[0, 2] == 11, o.T
assert o.g20_30[0, 2] == 0 and abs(o.g15_60[0, 2] - 10 / 11) < 1e-6
assert o.n_new[0, 2] == 10 and o.g_new[0, 2] == 6  # the one after the 1.5 isn't new
o = run(storm("A", 0, [1.5, 1.0, 1.0]), storm("B", 0, [1.0, 1.0, 1.5], y=60))
assert o.n_new[0, 2] == 0 and o.n_new[1, 2] == 2 and o.g_new[1, 2] == 2, o.T
# A new number after 5 minutes, on course: joined, not by its own number.
o = run(storm("A", 0, [0.75] * 4), storm("B", 20, [1.75] * 3, x0=18.0))
assert o.own15_30[0, 1] == 0 and o.g15_30[0, 1] == 1 and o.g20_30[0, 1] == 0
# Another storm 25 km beside it: not joined.
assert run(storm("A", 0, [0.75] * 4), storm("B", 20, [1.75] * 3, x0=18.0, y=25)).g15_30[0, 1] == 0
# Growing: 0.5, 0.5, 0.75, 0.75: only those with a scan 12 to 20 minutes before are told; reports land on the storm.
r = pd.DataFrame(dict(t=[B + 3600 + 1500.0], lat=[35.02], lon=[-97 + 22 / 91.1], size=[2.0]))
o = run(storm("A", 0, [0.5, 0.5, 0.5, 0.75, 0.75, 0.75]), r=r)
assert o.n_up[0, 1] == 3 and o.n_flat.sum() == 0 and o.rep_many[0, 0] == 3 and o.rep_many[0, 1] == 2, o.T
print("fine")
