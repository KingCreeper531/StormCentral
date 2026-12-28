"""
The keeper's check before the count: on the learning days a network has not learned from, does the share with a tornado to come rise with the
score, also below a first chance of 0.05? Learning days only.

  python left_out.py <learning folder> <networks>
"""
import json
import sys

import numpy as np
import pandas as pd

import score as C  # before base: tornado-look has a score.py too
import base as B
import learn as L
import pairs as P

folder, nets = sys.argv[1:]
m, _, at = L.moments(folder)
x, y, w, extra = C.control(m, at), (m.y == 1).to_numpy(float), L.weight(m), L.draw(m, folder).astype(float)
part = np.array([B.fold(d) for d in m.day])
c = np.zeros(len(m))
for f in range(5):  # the control too: each fold by one that hasn't learned from it
    k = np.array([B.apart(d, f) for d in m.day])
    b = P.logit_fit(x[k], y[k], w[k], extra[k], 1.0)
    c[part == f] = x[part == f] @ b[:-1] + b[-1]
m["control"] = c
low, high = json.load(open(f"{folder}/share.json"))
life = np.where(m.y == 1, 1, 1 / np.where(m["first"] < 0.05, low, high))  # an ordinary moment stands for so many
for way in ("A", "B"):
    q = pd.concat([pd.read_parquet(f"{nets}/{way}{f}-left.parquet").assign(fold=f) for f in range(5)])
    # Five networks, five scales: each fold's scores are ranked among themselves.
    q["rank"] = q.groupby("fold").score.rank(pct=True)
    m = m.merge(q[["day", "storm", "t", "rank"]].drop_duplicates(["day", "storm", "t"]).rename(columns={"rank": way}), on=["day", "storm", "t"], how="left", validate="many_to_one")
assert m[["A", "B"]].notna().all().all()
for name, k in (("first chance below 0.05", m["first"] < 0.05), ("0.05 and more", m["first"] >= 0.05)):
    print(f"{name}: {int((m.y[k] == 1).sum())} to come, {int((m.y[k] == 0).sum())} ordinary; of 100 with one to come, from the lowest to the highest fifth of the score")
    for way in ("control", "A", "B"):
        g = pd.qcut(m[way][k], 5, labels=False, duplicates="drop")
        s = [100 * life[k][g == i][m.y[k][g == i] == 1].sum() / life[k][g == i].sum() for i in range(5)]
        print(f"  {way:8s}", " ".join(f"{v:5.1f}" for v in s))
