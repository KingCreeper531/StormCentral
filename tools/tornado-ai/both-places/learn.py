"""
Writes the candidate's models from the tables that tools/tornado-look/v2 makes; no days are chosen here.

  python learn.py first  <exam|final> <pickled first step>                                                       → first-<…>.txt
  NETS2=<tables read there> LABELS=<right there> \\
  python learn.py second <exam|final> <tables> <first scores> <network's tables> <list of days>                  → second-<…>.txt

The exam model leaves out every day within three days of an exam day (train.beside_exam), in both steps; the final one only the exam
days themselves. The levels are chosen by tools/tornado-proof/made_up_blocks.py (strong) and as 5 marks a day (weaker): README.md.
"""
import os
import pickle
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tornado-look", "v2"))
import numpy as np  # noqa: E402

import stack  # noqa: E402
import train as T  # noqa: E402

LOW, WAY = 0.004, "2net-turn"
what, which, *a = sys.argv[1:]
if what == "first":
    with open(a[0], "rb") as f:
        names, model = pickle.load(f)
    assert model.feature_name() == names
else:
    assert stack.NETS2 and stack.LABELS
    folder, first, nets, listed = a
    ds = [d for d in T.days(folder, listed) if which == "final" or not T.beside_exam(d)]
    x, y = [], []
    for d in ds:
        r, right, p = stack.rows(folder, first, nets, d)
        x.append(np.stack([r[n] for n in stack.USE[WAY]], 1).astype(np.float32)[p >= LOW])
        y.append(right[p >= LOW])
    model = stack.fit(WAY, np.concatenate(x), np.concatenate(y))
    print(which, len(ds), "days", sum(map(len, y)), "rows", int(sum(q.sum() for q in y)), "right")
model.save_model(os.path.join(HERE, f"{what}-{which}.txt"))
