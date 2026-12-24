"""Whole days (C) as a small table, so anybody can count again: whole-days.csv has, for every day and kind of mark, the marks and how many were right."""
import glob
import json
import os
import pickle

import numpy as np
import pandas as pd

import sets as S
import whole

D = pickle.load(open(f"{S.HERE}/data/sets-closed.pkl", "rb"))
s = D["whole"]
top = s.pt.fillna(0).values
turning = s.rot.values >= S.STRONG
on = {"jump, any storm": s.start.values, "rotation": turning, "rotation and jump": s.start.values & turning}
on |= {f"rotation from {x:.3f}": s.rot.values >= x - 1e-6 for x in np.arange(0.045, 0.0065, -0.001)}
on |= {f"ProbTor from {x}": top >= x for x in [90, 80, 70, 60, 50, 40, 35, 30, 25, 20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3]}
out = []
for k, v in on.items():
    m = s.iloc[whole.marks(s, v)]
    g = m.assign(right=m.next <= whole.AHEAD).groupby("day").right.agg(["size", "sum"]).reindex(D["days"].day, fill_value=0)
    out.append(pd.DataFrame({"day": g.index, "mark": k, "marks": g["size"].values, "right": g["sum"].values}))
t = pd.concat(out).merge(D["days"][["day", "block", "weight"]], on="day")
t.weight = t.weight.round(6)
t.to_csv(f"{S.HERE}/whole-days.csv", index=False)

# The answer again, from the table alone.
w = t.assign(m=t.marks * t.weight, r=t.right * t.weight).groupby("mark")[["m", "r"]].sum()
want = w.loc["rotation and jump"]
for name in ("rotation from", "ProbTor from"):
    l = w[w.index.str.startswith(name)].sort_values("m")
    print(name, "as many marks:", round(100 * np.interp(want.m, np.r_[0, l.m], np.r_[0, l.r]) / want.m, 3))
print("rotation and jump:", round(100 * want.r / want.m, 3))

r = json.load(open(f"{S.HERE}/result-after.json"))
lost = steps = 0
for d in D["days"].day:
    f = f"{S.HERE}/data/trk/{d}.parquet"
    if os.path.exists(f):
        x = pd.read_parquet(f, columns=["step", "lost"]).groupby("step").lost.max()
        lost, steps = lost + int(x.sum()), steps + len(x)
r["two-minute steps, of them without a satellite file"] = [steps, lost]
q = D["tor"][D["tor"].day == "2021-12-15"]
r["December 15, 2021: tornadoes, on a storm"] = [len(q), int((q.id >= 0).sum())]
h = D["half"]
c = h.case == 1
a, b = h[c].set_index(["day", "set"]).rate, h[~c].groupby(["day", "set"]).rate.mean()
more = a > b.loc[a.index]
g = more.astype(float).groupby(h[c].set_index(["day", "set"]).block).agg(["sum", "size"]).values
rng = np.random.default_rng(1)
z = [np.divide(*g[rng.integers(0, len(g), len(g))].sum(0)) for _ in range(1000)]
r["B, more lightning in the half hour before than in the earlier ones on average, of 100"] = [100 * more.mean(), *(100 * np.quantile(z, [0.025, 0.975]))]
json.dump(r, open(f"{S.HERE}/result-after.json", "w"), indent=1, default=float)
print({k: v for k, v in r.items() if isinstance(v, list) and k != "day table"})
