"""python test_count.py: made-up storms with a known answer."""
import numpy as np
import pandas as pd

import count as C

r = np.random.default_rng(0)
n = 60_000
days = pd.date_range("2016-03-01", periods=600).strftime("%Y-%m-%d").to_numpy()
size = r.choice([0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 4.0], n)
a = pd.DataFrame(dict(storm=r.integers(0, 300, n), half=0, day=r.choice(days, n), size=size, lon=-97.0, km=80.0, sun=10.0, people=r.choice([5000, 50_000, 200_000], n), places=1.0, beside=0.0))
a = a.drop_duplicates(["day", "storm"]).reset_index(drop=True)
g = a["size"] * r.choice([0.6, 1.2], len(a), p=[0.7, 0.3])  # known: 70 of 100 smaller
a["ground"] = np.where(r.random(len(a)) < 0.2, g.round(2), np.nan)
low = (a["size"] < 0.9) & (r.random(len(a)) < 0.03)
a.loc[low, "ground"] = 2.0  # known: 3 of 100 small ones with 2 inches
a.loc[low, "beside"] = np.where(r.random(low.sum()) < 0.5, 1.5, 0.0)
a = C.prepare(a)
l = pd.DataFrame(dict(size=[1.0, 2.0]))
o = C.run(a, l)
for c in (2, 3, 4, 5):
    s = o[c][2]
    assert s[1] < 70 < s[2] and abs(s[0] - 70) < 4, s
assert o[5][3][0] in (1.8, 2.4) and o[5][4][0] == 4.8 and o[1][3][0] == 0.6 and o[1][4][0] == 1.2
W = C.draws(a.block.max() + 1)
q = C.weigh(a[a.ground.notna()])
f = C.fake(q, W)
assert np.allclose(np.sort(f.ground), np.sort(q.ground)) and (f.groupby("day").ground.sum() - q.groupby("day").ground.sum()).abs().max() < 1e-6
assert C.usable(o, o)[-4:] == [2, 3, 4, 5]
# Weights: two half hours of one storm share its weight.
z = pd.DataFrame(dict(day="2016-05-01", storm=[1, 1, 2], size=[2.0, 2.0, 2.0], ground=[1.0, 1.0, 3.0]))
z = C.weigh(C.prepare(z))
assert C.found(z, np.ones((3, 1)))[0][0] == 50
print("fine")
