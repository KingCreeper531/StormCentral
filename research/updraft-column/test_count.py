"""python test_count.py: made-up storms. Is an effect of the column found, is nothing found where there is none, and what does a measuring error do?"""
import datetime as dt

import numpy as np
import pandas as pd

import count as C


def world(seed, effect, error=0.0, days=126, each=70, empty=False):
    r = np.random.default_rng(seed)
    n = days * each
    d = np.repeat([str(dt.date(2021, 1, 1) + dt.timedelta(days=int(k))) for k in np.sort(r.choice(1600, days, replace=False))], each)
    kind = np.repeat(r.normal(size=days), each)  # storms of one day are alike
    up = r.normal(size=n) + 0.5 * kind  # the updraft, seen by the column
    if empty:  # the column stands for nothing else that matters: not for the growth so far, not for the kind of day
        up = r.normal(size=n)
    grow = (0 if empty else 0.5) * up + r.normal(size=n)
    mesh, vild = np.maximum(0, 0.5 + 0.4 * r.normal(size=n) + 0.2 * up), np.maximum(0.2, 1.8 + 0.6 * r.normal(size=n) + 0.3 * up)
    q = pd.DataFrame({"day": d, "mesh": mesh, "vild": vild, "size": r.lognormal(5, 1, n), "km": r.uniform(10, 180, n)})
    seen = up + error * r.normal(size=n)
    q["column"] = np.where(seen > -0.3, np.expm1(np.clip(1.5 + seen, 0, 5)), 0.0)
    q["column_old"] = np.where(r.random(n) < 0.03, np.nan, np.maximum(0, q.column * r.lognormal(0, 0.4, n)))
    q.loc[r.random(n) < 0.05, "column"] = np.nan
    for c, s in (("mesh", 0.25), ("vild", 0.45)):
        for m in (15, 30):
            q[f"{c}_before{m}"] = np.maximum(0, q[c] - s * 0.4 * grow - s * 0.5 * r.normal(size=n))
            q[f"{c}_after{m}"] = np.maximum(0, q[c] + s * (0.3 * grow + effect * up + 0.4 * kind - 0.6 + r.normal(size=n)))
            for t in ("before", "after"):
                q[f"how_{t}{m}"] = np.where(r.random(n) < 0.1, "gone", "number")
                q.loc[q[f"how_{t}{m}"] == "gone", f"{c}_{t}{m}"] = np.nan
    return C.prepare(q)


C.DRAWS = 1000
C.weights.__defaults__ = (1, 1000)
for name, effect, error in (("empty", 0.0, 0.0), ("only through the growth so far", 0.0, 0.0), ("small", 0.15, 0.0), ("clear", 0.4, 0.0), ("clear, column badly measured", 0.4, 1.0)):
    got = []
    for s in range(3):
        r = C.main_numbers(world(10 + s, effect, error, empty=name == "empty"), world(50 + s, effect, error, empty=name == "empty"), more=False)
        got += [(x["more"], x["range"], x["fake"], x["answer"]) for x in r.values()]
    print(f"{name}: more of 100 {np.mean([g[0] for g in got]):.1f}; ranges about {np.mean([g[1][1] - g[1][0] for g in got]) / 2:.1f} to each side; fake {np.mean([g[2] for g in got]):.1f}; answers", {a: sum(g[3] == a for g in got) for a in ("yes", "no", "undecided")})
