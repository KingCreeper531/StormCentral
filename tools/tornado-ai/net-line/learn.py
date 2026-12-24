"""
Writes the candidate's models from the tables that tools/tornado-look/v2 makes; no days are chosen here.

  python learn.py first  <exam|final> <pickled first step>                             → first-<…>.txt
  python learn.py second <exam|final> <tables> <first scores> <network's tables> <list of days>   → second-<…>.json
  python learn.py level  <tables> <second step's scores in folds> <way> <list of days> <marks a day, strong> <weaker>     → levels.json

The exam model leaves out every day within three days of an exam day (train.beside_exam), in both steps; the final one only the exam days themselves.
"""
import json
import os
import pickle
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tornado-look", "v2"))
import numpy as np  # noqa: E402

import report as R  # noqa: E402
import stack  # noqa: E402
import train as T  # noqa: E402

LOW = 0.004


def write(name, what):
    with open(os.path.join(HERE, name), "w") as f:
        json.dump(what, f, indent=1)


what, *a = sys.argv[1:]
if what == "first":
    with open(a[1], "rb") as f:
        names, model = pickle.load(f)
    assert model.feature_name() == names
    model.save_model(os.path.join(HERE, f"first-{a[0]}.txt"))
elif what == "second":
    which, folder, first, nets, listed = a
    ds = [d for d in T.days(folder, listed) if which == "final" or not T.beside_exam(d)]
    names, x, y = stack.USE["net-line"], [], []
    for d in ds:
        r, right, p = stack.rows(folder, first, nets, d)
        k = p >= LOW
        x.append(np.stack([r[n] for n in names], 1).astype(np.float32)[k])
        y.append(right[k])
    m = stack.fit("net-line", np.concatenate(x), np.concatenate(y))
    write(f"second-{which}.json", {"names": names, "mid": m.mid.tolist(), "mean": m.m.tolist(), "sd": m.s.tolist(), "weights": m.lr.coef_[0].tolist(), "constant": float(m.lr.intercept_[0]), "days": len(ds), "rows": int(sum(map(len, y))), "right": int(sum(q.sum() for q in y))})
else:
    folder, scores, way, listed, *goals = a
    ds = T.days(folder, listed)
    os.environ["PLACE"] = "tornado"
    s = R.said(folder, scores, way, ds)
    by = [R.J.table(q) for _, q in s.groupby("day")]
    begins = [R.O.begins(d) for d, _ in s.groupby("day")]
    count = lambda h: sum(sum(b <= q[0][i] < b + 86400 for i in R.J.marks(q, h)) for q, b in zip(by, begins))
    levels = {}
    for name, goal in zip(("strong", "weaker"), goals):
        low, high = float(s.score.min()), 1.0
        for _ in range(20):
            mid = (low + high) / 2
            low, high = (mid, high) if count(mid) > float(goal) * len(ds) else (low, mid)
        levels[name] = round(high, 4)
        print(name, levels[name], count(levels[name]) / len(ds))
    write("levels.json", levels)
