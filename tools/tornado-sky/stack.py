"""
Does the sky add to the chance? Small trees that correct path 2's chance, with and without the new columns, on the same rows.

  python stack.py <work> <columns folder> <places.parquet> <list of days> <idea>[,<idea>…] [first random number]

<work> holds events/<year>.csv.gz. Each fifth of the days is scored by trees that learned from the others, without the 3 days next to it.
"""
import datetime as dt
import os
import sys
from multiprocessing import Pool

import lightgbm as lgb
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "../tornado-early"), os.path.join(HERE, "../tornado-proof"), os.path.join(HERE, "../tornado-look/v2"), os.path.join(HERE, "../tornado-look")]
import gate  # noqa: E402

# Fixed before the first result, and not tuned.
TREES = {"objective": "binary", "learning_rate": 0.03, "num_leaves": 7, "min_child_samples": 400, "feature_fraction": 0.5, "bagging_fraction": 0.7, "bagging_freq": 1, "lambda_l2": 20.0, "max_bin": 127, "verbose": -1, "num_threads": 1}
TURNS, RUNS, GOALS = 200, 4, (2, 4, 7, 13)
BASE = ["z", "z_trees", "network_odds", "radar_km"]
AGES = ("g_age", "c_age")  # for checks only: they could tell the satellite or the year
IDEAS = {
    "none": lambda c: False,
    "all": lambda c: c.startswith(("g_", "c_")) and c not in AGES,
    "lightning": lambda c: c.startswith("g_") and c not in AGES,
    "clouds": lambda c: c.startswith("c_") and c not in AGES,
    "eight": lambda c: c[:1].isdigit(),
}


def score(a):
    q, names, fold, seed = a
    days = np.array(sorted(set(q.day)))
    near = {str(dt.date.fromisoformat(d) + dt.timedelta(days=k)) for d in days[[q.fold[q.day == d].iloc[0] == fold for d in days]] for k in range(-3, 4)}
    may, test = ~q.day.isin(near).to_numpy(), (q.fold == fold).to_numpy()
    x, y, w = q[names].to_numpy(np.float32), q.right.to_numpy(np.float32), q.day_weight.to_numpy(float)
    m = lgb.train(TREES | {"seed": seed}, lgb.Dataset(x[may], y[may], weight=w[may] / w[may].mean(), init_score=q.z.to_numpy()[may]), TURNS)
    return fold, m.predict(x[test], raw_score=True) + q.z.to_numpy()[test], m.feature_importance("gain")


def chances(q, names, first=0):
    out = np.zeros(len(q))
    with Pool(4) as p:
        for f, s, _ in p.imap_unordered(score, [(q, names, f, first + r) for f in range(5) for r in range(RUNS)]):
            out[(q.fold == f).to_numpy()] += 1 / (1 + np.exp(-s)) / RUNS
    return out


def counted(a):
    """Per level: marks, right ones, right before or without a warning; the last three again for places over 100 km from a radar; found."""
    import judge as J

    day, q, grid, tor = a
    x, points = J.table(q.rename(columns={"time": "t", "score_": "score"}).assign(id=q.track.astype(str))[["t", "lat", "lon", "east", "north", "score", "id"]]), None
    order = q.assign(id=q.track.astype(str)).sort_values(["time", "score_", "id"], ascending=[True, False, True], kind="stable")
    free, far = ~(order.warning_here | order.warning_there).to_numpy(), (order.radar_km > 100).to_numpy()
    points = J.path(tor)
    out, seen = np.zeros((8, len(grid))), {}
    for k, h in enumerate(grid):
        found = set()
        for i in J.marks(x, h):
            if i not in seen:
                seen[i] = J.right(x, i, points)
            r = seen[i]
            out[:3, k] += 1, bool(r), bool(r) and free[i]
            if far[i]:
                out[3:6, k] += 1, bool(r), bool(r) and free[i]
            found |= {j for j in r if tor[j]["day"] == day}
        out[6, k] = len(found)
        out[7, k] = sum(tor[j]["far"] for j in found)
    return out


def count(q, s, days, tor):
    q = q.assign(score_=s)
    grid = np.quantile(s, np.r_[np.linspace(0, 0.9, 40), np.linspace(0.905, 0.9995, 50)])
    by, none = dict(tuple(q.groupby("day"))), q[:0]
    b = lambda d: dt.datetime.fromisoformat(d + "T12:00+00:00").timestamp()
    near = lambda d: [x for x in tor if abs(x["t0"] - b(d) - 43200) < 54000]
    with Pool(4) as p:
        return np.stack(p.map(counted, [(d, by.get(d, none), grid, near(d)) for d in days], chunksize=4), 2)


def compare(res, days, w, tornadoes, on, what=(0, 1), goals=GOALS, seed=1):
    """Right of 100 at the same number of marks a day (all places, or the far ones alone), and the difference to the first one."""
    import judge as J

    J.DRAWS = 10000
    W = np.c_[(w * on)[:, None], J.draws(days, seed) * (w * on)[:, None]]
    per = W.sum(0)
    first = None
    for name, n in res.items():
        m = n @ W / per
        line, now = [], {}
        for g in goals:
            k = [np.interp(-g, -m[what[0], :, j], np.arange(m.shape[1])) for j in range(m.shape[2])]
            at = lambda i: np.array([np.interp(k[j], np.arange(m.shape[1]), m[i, :, j]) for j in range(m.shape[2])])
            r, e, f = 100 * at(what[1]) / g, at(what[1] + 1), 100 * at(6)[0] / (tornadoes @ W[:, 0] / per[0])
            now[g] = r, 100 * e / np.maximum(at(what[1]), 1e-9)
            text = f"{g}: {r[0]:4.1f} [{np.percentile(r[1:], 5):.0f}-{np.percentile(r[1:], 95):.0f}]"
            text += f" early {now[g][1][0]:2.0f}" + (f" found {f:.0f}" if what[0] == 0 else "")
            if first:
                d, h = r - first[g][0], now[g][1] - first[g][1]
                text += f" ({d[0]:+.1f} [{np.percentile(d[1:], 5):+.1f}, {np.percentile(d[1:], 95):+.1f}; 99% {np.percentile(d[1:], 0.5):+.1f}, {np.percentile(d[1:], 99.5):+.1f}], early {h[0]:+.0f} [{np.percentile(h[1:], 5):+.0f}, {np.percentile(h[1:], 95):+.0f}])"
            line.append(text)
        first = first or now
        print(f"{name:10s}", " | ".join(line), flush=True)


def main(work, folder, places, listed, ideas, first=0):
    import objects as O
    from truth import km
    import json

    days = sorted(open(listed).read().split())
    q = gate.load(folder, places, days)
    q["z"], q["z_trees"] = (np.log(np.clip(q[c], 1e-3, 0.999) / (1 - np.clip(q[c], 1e-3, 0.999))) for c in ("blend", "trees"))
    q = pd.concat([q, gate.eight(q)], axis=1)
    radars = np.array(list(json.load(open(os.path.join(HERE, "../tornado-look/radars.json"))).values()), float)[:, :2]
    tor = [x for x in O.tornadoes(work)]
    for x in tor:
        x["far"] = bool(km(radars[:, 0], radars[:, 1], x["lat"], x["lon"]).min() > 100)
    w = pd.read_parquet(places, columns=["day", "day_weight"]).drop_duplicates("day").set_index("day").day_weight.reindex(days).to_numpy(float)
    w = np.where(np.isfinite(w), w, np.nanmax(w))
    res = {"path 2": count(q, q.p.to_numpy(), days, tor)}
    for i in ["none", *ideas]:
        names = BASE + [c for c in q if IDEAS[i](c)]
        res[i] = count(q, chances(q, names, first), days, tor)
    n = np.array([sum(x["day"] == d for x in tor) for d in days], float)
    every = np.ones(len(days))
    rest = every.copy()
    rest[np.argsort(-n)[:3]] = 0
    base = {k: v for k, v in res.items() if k != "path 2"}
    print(len(days), "days,", len(q), "rows,", int(n.sum()), "tornadoes; right of 100 at so many marks a day [90%], early: right marks before or without a warning, of 100 right ones")
    compare({"path 2": res["path 2"]} | base, days, w, n, every)
    print("the same, against the trees without the sky:")
    compare(base, days, w, n, every)
    print("without the three biggest days,", *(days[k] for k in np.argsort(-n)[:3]))
    compare(base, days, w, n, rest)
    new = np.array([d >= "2025-04-07" for d in days], float)
    for name, on in (("GOES-16", 1 - new), ("GOES-19", new)):
        print(name, int(on.sum()), "days")
        compare(base, days, w, n, on)
    print("only marks at places over 100 km from a radar")
    compare(base, days, w, n, every, (3, 4), (0.5, 1, 2, 4))


if __name__ == "__main__":
    main(*sys.argv[1:5], sys.argv[5].split(","), int(sys.argv[6]) if len(sys.argv) > 6 else 0)
