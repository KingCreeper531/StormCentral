"""
The list "without" of RADAR-ONLY.md: version 1's second step (tornado-look/v2/stack.py, way "2net-turn": its trees, its setting, first chance may only
raise) on what is left without ProbSevere and without the network: the first chance, km to the radar, and the measured rotation where the tornado usually is.

  python without.py <work with events/> <rows> <second-rows>[,<another>] <out>      only `teach`; five folds of 14 days, 3 days clear; DAYS=<list>: a trial on fewer

Out: second/<day>.parquet (row, first, second), second-fold0..4.txt, without.json: level at 2.7 marks a day, counting border, and the keeper's
check: of the marks at that level, how many begin on a row whose first chance is under the reading border (from numbers of marks alone).
"""
import hashlib
import json
import os
import sys
import time
from multiprocessing import Pool

import lightgbm as lgb
import numpy as np
import pandas as pd

import rows as R
import stand_in as S
import which_days as D
import train as T
from second_rows import LOW, TURN

GOAL, READING = 2.7, 0.02049
USE = ["first", "c_range", *TURN, "t_rise", "t_both"]
P = T.PARAMS | {"num_leaves": 7, "min_child_samples": 300, "learning_rate": 0.04, "feature_fraction": 0.5, "monotone_constraints": [int(n == "first") for n in USE]}


def day_rows(a):
    day, folder, looks, tor = a
    f = [f"{q}/{day}.parquet" for q in looks if os.path.exists(f"{q}/{day}.parquet")]
    assert len(f) == 1, (day, f)
    d = pd.read_parquet(f[0]).set_index("row")
    d = S.label((f"{folder}/{day}.parquet", tor)).iloc[d.index].reset_index(drop=True).join(d.reset_index()).assign(day=day)
    d["t_rise"], d["t_both"] = d.t_vrot - d.t_mean30, np.minimum(d.t_vrot, d.t_vrot2)
    return d[["day", "row", "storm", "t", "lat", "lon", "east", "north", "y", *USE]]  # places are at_tornado's (S.label moves them)


def table(a):
    b, g, low = a
    q = g[g.second >= low]
    q = q.assign(score=q.second, t=q.t + R.CALC_S, id=q.storm.astype(str)).sort_values(["t", "score", "id"], ascending=[True, False, True], kind="stable")
    return b, S.J.table(q), q["first"].to_numpy(), q.row.to_numpy()  # in the judge's own order, so that its indices fit


def begun(x, h):
    """The rows on which a mark begins within the day."""
    b, z = x[:2]
    i = np.array(S.J.marks(z, h), int)
    return i[(z[0][i] >= b) & (z[0][i] < b + 86400)] if len(i) else i


if __name__ == "__main__":
    work, folder, looks, out = sys.argv[1:]
    os.makedirs(f"{out}/second", exist_ok=True)
    a, days, tor = time.time(), D.may_know(open(os.environ["DAYS"]).read().split() if os.environ.get("DAYS") else D.TEACH), D.tornadoes(work)
    b = {d: S.J.prepare.run.begins(d) for d in days}
    with Pool(4) as p:
        d = pd.concat(p.map(day_rows, [(x, folder, looks.split(","), [q for q in tor if q["t1"] > b[x] - 7200 and q["t0"] < b[x] + 93600]) for x in days], chunksize=8), ignore_index=True)
    x = d[USE].to_numpy(np.float32)
    q = np.clip(d["first"].to_numpy(float), 1e-5, 1 - 1e-5)
    x[:, 0] = np.log(q / (1 - q))
    y, fold = d.y.to_numpy(np.float32), d.day.map(T.fold).to_numpy()
    d["second"] = 0.0
    for f in range(5):
        near = {c: T.apart(c, f) for c in days}
        k = d.day.map(near).to_numpy(bool)
        m = lgb.train(P, lgb.Dataset(x[k], y[k], feature_name=USE), 250)
        m.save_model(f"{out}/second-fold{f}.txt")
        d.loc[fold == f, "second"] = m.predict(x[fold == f], num_threads=4)
    for c, g in d.groupby("day"):
        g[["row", "first", "second"]].to_parquet(f"{out}/second/{c}.parquet", index=False)
    t = [table((b[c], g, 0.02)) for c, g in d.groupby("day")]
    lo, hi = 0.02, 0.9
    for _ in range(16):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if sum(len(begun(z, mid)) for z in t) > GOAL * len(days) else (lo, mid)
    first = np.concatenate([z[2][begun(z, hi)] for z in t])
    say = {"days": len(days), "rows": len(d), "level": round(hi, 5), "counting border": round(hi / 4, 5), "marks": len(first),
           "of 100 marks begin under a first chance of": {str(k): round(100 * float((first < k).mean()), 1) for k in (0.0112, READING / 2, READING, 0.03, 0.041)}}
    say["sha256"] = {f"second-fold{f}.txt": hashlib.sha256(open(f"{out}/second-fold{f}.txt", "rb").read()).hexdigest() for f in range(5)}
    json.dump(say, open(f"{out}/without.json", "w"), indent=1)
    print(json.dumps(say, indent=1), round(time.time() - a), "s")
