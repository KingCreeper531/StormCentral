"""python test_count.py: made-up visits with a known answer: 10 of 100 alone, 40 of 100 in a line."""
import numpy as np
import pandas as pd

import count as C

r = np.random.default_rng(0)
n = 40_000
days = pd.date_range("2016-03-01", periods=700).strftime("%Y-%m-%d").to_numpy()
a = pd.DataFrame(dict(day=r.choice(days, n), place=r.integers(0, 100, n), storm=r.integers(0, 50, n), end=r.random(n) * 86400, size=1.25, listed=r.random(n) < 0.8, kind=r.choice(["alone", "line"], n), there=True, far=40.0, same=0))
p = np.where(a.kind == "line", 0.4, 0.1)
a["wait"] = np.where(r.random(n) < p, r.uniform(0, 120, n), np.nan)
a["wait15"] = a.wait.where(r.random(n) < 0.5)
a["fake"] = a["fake_other"] = np.nan
o = C.run(C.prepare(a), pd.DataFrame(dict(lat=35.0, lon=np.linspace(-110, -80, 100), people=5000.0)))
assert o["alone"][1] < 10 < o["alone"][2] and o["line"][1] < 40 < o["line"][2] and o["group"] is None
assert C.share([1, 0, 0], np.array([0, 0, 0]), np.ones((1, 1)), [1, 1, 2])[0] == 25
C.verdict(o, o)
print("fine")
