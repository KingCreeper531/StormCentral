"""The one setting of a) for later, picked on all learning days:  python place_setting.py <work> <folder> <days.txt> <out.json>"""
import json
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import place_count as C

work, folder, listed, out = sys.argv[1:]
days = sorted(open(listed).read().split())
tor = C.J.prepare.tornadoes(work)
d = pd.read_parquet(f"{folder}/rows.parquet").assign(id=lambda q: q.storm.astype(str))
d["row"] = np.arange(len(d))
truth = {}
for k in days:
    b = C.J.prepare.run.begins(k)
    near = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
    truth[k] = C.J.path(near), near
ls = C.looks(folder)
F = [f for k, g in d.groupby("day") for f in C.facts((k, g, {q: v for q, v in ls.items() if q[0] == k}))]
D = d.set_index("row").loc[[f["row"] for f in F]].reset_index()
D["t"] = D.t.astype(float)
step = {a: [round(float(x), 2) for x in np.median(C.steps(D, F, truth, a)[:, 1:], 0)] for a in C.SET_A}


def one(a):
    return int(C.count(C.changed(D, F, a=a, step=step[a]), days, truth)[1].sum())


with Pool(4) as p:
    r = dict(zip(C.SET_A, p.map(one, C.SET_A)))
best = max(C.SET_A, key=lambda a: r[a])
print({str(k): v for k, v in r.items()})
q = {"rotation_at_least_m_s": best[0], "within_km_of_the_expected_place": best[1], "step_from_the_rotation_km": {"ahead": step[best][0], "right": step[best][1]}, "learned_on": "663 open days, October 2020 to December 2022", "right_marks_there": r[best], "today": 426}
json.dump(q, open(out, "w"), indent=1)
print(q)
