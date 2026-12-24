"""
What has to be beaten: NOAA's ProbHail and ProbWind, and radar hail size over a limit, by the rules of count.py.

  python noaa.py <tables> <list of days> <2 or 3: NOAA's version> [processes]

Version 3: live files since August 2025 and published.py's days of 2023, there only at the storm minutes that were published; every
number is then counted at just these minutes. Version 2: all days before August 2025. My own check days are left out.
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import count as C
import draw_days
import reports as R

COLUMNS = ["_now", "_lat", "_lon", "_east", "_south", "_track", "_people", "_phail", "_pwind", "_mesh", "_v3", "_3hail", "_3wind", "mesh_max30"]
LEVELS = {"noaa": np.r_[1:20, 20:100:2].astype(float), "mesh": np.arange(0.1, 4.01, 0.1) - 1e-3}
OF = {"hail1": "hail", "hail2": "hail", "wind": "wind", "gust": "wind", "hail175": "hail"}
STEPS = np.r_[0, 2, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 101]


def load(folder, day, version, columns=()):
    q = pq.read_table(f"{folder}/{day}.parquet", columns=[*COLUMNS, *("_" + k for k in R.KINDS), *columns]).to_pandas()
    new = q._v3 if len(q) else np.zeros(0, bool)
    if version == 3:
        q = q[q._3hail.notna()].reset_index(drop=True)
    else:
        q = q[~new].reset_index(drop=True)
    q["hail"], q["wind"] = (q._3hail, q._3wind) if version == 3 else (q._phail, q._pwind)
    return q


def there(folder, listed, version):
    check = set(open(os.path.join(R.HERE, "check-days.txt")).read().split())
    days = [d for d in open(listed).read().split() if d not in check and os.path.exists(f"{folder}/{d}.parquet")]
    return sorted(d for d in days if (draw_days.kind(d) in ("new", "published") if version == 3 else draw_days.kind(d) != "new"))


def one(a):
    folder, day, version = a
    q = load(folder, day, version)
    D = C.Day(q, pd.read_parquet(f"{folder}/owned-{day}.parquet"), R.O.begins(day))
    out = {}
    for k, h in OF.items():
        for m in (30, 60):
            out[k, m, "noaa"] = D.count(q[h], LEVELS["noaa"], k, m)
            out[k, m, "mesh"] = D.count(q._mesh, LEVELS["mesh"], k, m)
            b = np.digitize(q[h], STEPS) - 1
            for name, use in (("all", np.ones(len(q), bool)), ("people", q._people.to_numpy() >= C.CROWD)):
                y = (q["_" + k] <= m).to_numpy()
                out[k, m, "said " + name] = np.stack([np.bincount(b[use], v[use], len(STEPS)) for v in (np.ones(len(q)), y, q[h].to_numpy(float) / 100)])
    meta = pq.read_schema(f"{folder}/{day}.parquet").metadata
    return out, eval(meta[b"reports"]), eval(meta[b"with"]), len(q)


def gather(folder, days, version, processes):
    with Pool(processes) as p:
        got = p.map(one, [(folder, d, version) for d in days], chunksize=4)
    n = {k: np.stack([g[0][k] for g in got], -1) for k in got[0][0]}
    return n, {k: np.array([[g[j][k] for g in got] for j in (1, 2)], float) for k in R.KINDS}


def main(folder, listed, version, processes=3):
    days = there(folder, listed, version)
    w = pd.Series(draw_days.weights(days))[days].to_numpy(float) if version == 2 else np.ones(len(days))
    n, rep = gather(folder, days, version, processes)
    W = C.draws(days) * w[:, None]
    total = np.maximum(W.sum(0), 1e-9)
    f = lambda x: f"{100 * x[0]:.1f} [{', '.join(f'{100 * v:.1f}' for v in x[1])}]"
    share = lambda a, b: ((a @ w) / max(b @ w, 1e-9), C.between((a @ W) / np.maximum(b @ W, 1e-9)))
    print(f"NOAA's version {version}: {len(days)} days, {days[0]} to {days[-1]}; ranges 99%")
    for k in R.KINDS:
        print(f"\n== {k}: {int(rep[k][0].sum())} reports, {int(rep[k][1].sum())} at a storm")
        for m in (60, 30):
            x, y = n[k, m, "noaa"], n[k, m, "mesh"]
            show = [("NOAA 50%", x[:, list(LEVELS["noaa"]).index(50)]), ("NOAA 80%", x[:, list(LEVELS["noaa"]).index(80)]), ("NOAA 20%", x[:, list(LEVELS["noaa"]).index(20)])]
            show += [(f"{s} in on radar", y[:, int(np.argmin(abs(LEVELS["mesh"] - s)))]) for s in ((1, 2) if "2" in k else (1,))]
            for name, z in show[: 9 if m == 60 else 1]:
                print(f"  {m} min, {name:15s} {z[0] @ w / w.sum():6.1f} marks a day, right {f(share(z[1], z[0]))}, where people live {f(share(z[3], z[2]))}, reports found {f(share(z[4], rep[k][1]))} of 100")
            goal = (y[0, int(np.argmin(abs(LEVELS["mesh"] - 2)))] if k in ("hail2", "hail175") else x[0, list(LEVELS["noaa"]).index(50)]) @ w
            (a, ok), (b, ok2) = C.at_marks(x, w, goal), C.at_marks(y, w, goal)
            d = a[1] - b[1]
            big = np.argsort(-rep[k][0])[:3]
            rest = np.setdiff1d(np.arange(len(days)), big)
            print(f"  {m} min, at {goal / w.sum():.1f} marks a day: right NOAA {100 * (a[1] @ w) / goal:.1f}, radar size {100 * (b[1] @ w) / goal:.1f} of 100; right marks a day NOAA minus radar size {d @ w / w.sum():+.2f} {[round(v, 2) for v in C.between((d @ W) / total)]}, without the 3 biggest days {d[rest] @ w[rest] / w[rest].sum():+.2f}{'' if ok and ok2 else ' (levels too few)'}")
        s = n[k, 60, "said people"] @ w
        s2 = n[k, 60, "said people"] @ W
        print("  60 min, where people live, said → came: " + "; ".join(f"{100 * s[2, i] / s[0, i]:.0f} → {100 * s[1, i] / s[0, i]:.1f} [{', '.join(f'{100 * v:.1f}' for v in C.between(s2[1, i] / np.maximum(s2[0, i], 1e-9)))}]" for i in range(len(STEPS) - 1) if s[0, i] > 30))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]), *map(int, sys.argv[4:]))
