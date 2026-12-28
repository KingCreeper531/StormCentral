"""
The first step of both lists, from the storm lists alone: path 1's trees (tornado-look/v2/train.py: its settings, its half of the rows, one way
only where it says so) on rows.py's columns, towards "a mark begun here would be right" where the storm's tornado usually is.

  python first.py <work with events/> <rows> <out>

Five folds of 14-day blocks, 3 days clear. A day of `teach` is scored by the one model that hasn't learned from it or its neighbours; any other day
by the mean of the five. Level: the chance that makes 2.7 marks a day on `teach`, by the judge's marks, from their number alone. Nothing is tuned.
Out: first-fold0..4.txt, chances/<day>.npy (one per row), first.json
"""
import hashlib
import json
import os
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows as R
import stand_in as S
import which_days as D
import train as T  # tornado-look/v2

AHEAD = 2.7


def marks_of(a):
    begin, f, p, low = a
    d = pd.read_parquet(f, columns=["storm", "t", "lat", "lon", "east", "north"])
    k = p >= low
    q = S.J.at_tornado(d[k].assign(score=p[k], t=d.t[k] + R.CALC_S, id=d.storm[k].astype(str)))
    return begin, S.J.table(q)


def count(tables, h):
    n = 0
    for b, z in tables:
        t = z[0][S.J.marks(z, h)] if len(z[0]) else z[0]
        n += int(((t >= b) & (t < b + 86400)).sum())
    return n


if __name__ == "__main__":
    work, folder, out = sys.argv[1:]
    os.makedirs(f"{out}/chances", exist_ok=True)
    days = D.may_know(D.TEACH)
    a = time.time()
    tor = D.tornadoes(work)
    b = {d: S.J.prepare.run.begins(d) for d in days}
    with Pool(4) as p:
        d = pd.concat(p.map(S.label, [(f"{folder}/{x}.parquet", [q for q in tor if q["t1"] > b[x] - 7200 and q["t0"] < b[x] + 93600]) for x in days], chunksize=8), ignore_index=True)
    X, y, day = d[R.C].to_numpy(np.float32), d.y.to_numpy(bool), d.day.to_numpy()
    t, begin = d.t.to_numpy(), d.day.map(b).to_numpy()
    codes, names = pd.factorize(day)
    draw = np.zeros(len(d), bool)
    for i, x in enumerate(names):  # path 1's draw: half of a day's rows
        k = np.flatnonzero(codes == i)
        draw[k] = np.random.default_rng([0, T.dt.date.fromisoformat(x).toordinal()]).random(len(k)) < 0.5
    draw &= (t >= begin) & (t < begin + 86400)
    fold, held = np.array([T.fold(x) for x in names])[codes], np.zeros(len(d))
    used = []
    for f in range(5):
        k = draw & np.array([T.apart(x, f) for x in names])[codes]
        m = T.trees(X[k], y[k], R.C)
        m.save_model(f"{out}/first-fold{f}.txt")
        held[fold == f] = m.predict(X[fold == f], num_threads=4)
        used.append(int(len(set(day[k]))))
    for i, x in enumerate(names):
        np.save(f"{out}/chances/{x}.npy", held[codes == i].astype(np.float32))
    with Pool(4) as p:
        tables = p.map(marks_of, [(b[x], f"{folder}/{x}.parquet", held[codes == i], 0.02) for i, x in enumerate(names)], chunksize=8)
    goal, lo, hi = AHEAD * len(days), 0.02, 0.9
    for _ in range(16):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if count(tables, mid) > goal else (lo, mid)
    say = {"days": len(days), "rows": len(d), "days learned from in each fold": used, "level": round(hi, 5), "marks at the level": count(tables, hi), "reading border": round(hi / 8, 5)}
    say["rows above, of 1,000"] = {str(k): round(1000 * float((held >= k).mean()), 1) for k in (0.0112, round(hi / 8, 5), round(hi / 4, 5))}
    say["sha256"] = {f"first-fold{f}.txt": hashlib.sha256(open(f"{out}/first-fold{f}.txt", "rb").read()).hexdigest() for f in range(5)}
    json.dump(say, open(f"{out}/first.json", "w"), indent=1)
    print(json.dumps(say, indent=1), round(time.time() - a), "s")
