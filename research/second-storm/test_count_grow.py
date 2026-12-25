"""python test_count_grow.py: made-up storms, 8 of 100 at 1.00 grow, 1 of 100 at 0.50."""
import numpy as np
import pandas as pd

import count as C
import count_grow as G

r = np.random.default_rng(0)
n = 60_000
days = pd.date_range("2016-03-01", periods=700).strftime("%Y-%m-%d").to_numpy()
a = pd.DataFrame(dict(day=r.choice(days, n), c=r.integers(0, 3, n), n=4, lon=r.uniform(-110, -80, n), t=r.random(n) * 1e6, many=2, rep_many=0, n_up=2, n_flat=2, n_new=4))
g = (r.random(n) < np.array([0.01, 0.03, 0.08])[a.c]).astype(float)
for k in ("g15_30", "own15_30", "g15_15", "g15_60", "g10_30", "g20_30", "fake_g15_30"):
    a[k] = g
a["g_up"], a["g_flat"] = 2 * g, 0
a["g_new"] = 4 * g
o = G.run(C.prepare(a))
assert o["1.00"][0][1] < 8 < o["1.00"][0][2] and o["0.50 or less"][0][1] < 1 < o["0.50 or less"][0][2]
G.verdict(o, o)
print("fine")
