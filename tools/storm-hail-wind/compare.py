"""
Ideas against NOAA and radar hail size, at the same number of marks (DATA.md: what decides).

  python compare.py <tables> <list of days> <2 or 3: NOAA's version> <scores folder> <idea> [idea…]      MINUTES=30 for the other window

An idea's folder holds a table a day, row for row with the tables, with a chance in % for each danger.
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import count as C
import draw_days
import noaa as N
import reports as R

MAIN = ("hail1", "hail2", "wind")
SHOWN = {"hail1": "hail1", "hail2": "hail2", "wind": "wind", "hail175": "hail2", "gust": "wind"}  # counted with the chance for
MINUTES = int(os.environ.get("MINUTES", 60))


def said(folder, scores, idea, day, version, columns=()):
    """The day's rows of N.load, with the idea's chances beside them."""
    q = pq.read_table(f"{folder}/{day}.parquet", columns=["_3hail", "_v3"]).to_pandas()
    s = pd.read_parquet(f"{scores}/{idea}/{day}.parquet")
    if len(s) != len(q):
        raise ValueError(f"{idea} {day}: {len(s)} rows, {len(q)} in the table")
    return s[(q._3hail.notna() if version == 3 else ~q._v3).to_numpy()].fillna(0).reset_index(drop=True)


def one(a):
    folder, scores, ideas, day, version, grid = a
    q = N.load(folder, day, version)
    D = C.Day(q, pd.read_parquet(f"{folder}/owned-{day}.parquet"), R.O.begins(day))
    out = {}
    for k, use in SHOWN.items():
        out[k, "noaa"] = D.count(q[N.OF[k]], N.LEVELS["noaa"], k, MINUTES)
        out[k, "mesh"] = D.count(q._mesh, N.LEVELS["mesh"], k, MINUTES)
        for i in ideas:
            out[k, i] = D.count(said(folder, scores, i, day, version)[use], grid[i, use], k, MINUTES)
    return out, eval(pq.read_schema(f"{folder}/{day}.parquet").metadata[b"reports"])


def goals(n, w):
    x = {k: n[k, "noaa"][0, list(N.LEVELS["noaa"]).index(50)] @ w for k in SHOWN}
    two = n["hail2", "mesh"][0, int(np.argmin(abs(N.LEVELS["mesh"] - 2)))] @ w
    return x | {"hail2": two, "hail175": two}


def table(n, rep, days, w, title):
    W, total = C.draws(days) * w[:, None], w.sum()
    print(f"\n### {title}: {len(days)} days")
    goal = goals(n, w)
    for k in SHOWN:
        ideas = [i for a, i in n if a == k]
        x = {i: C.at_marks(n[k, i], w, goal[k]) for i in ideas}
        big = np.argsort(-rep[k], kind="stable")[:3]
        rest = np.setdiff1d(np.arange(len(days)), big)
        against = "mesh" if k in ("hail2", "hail175") and x["mesh"][0][1] @ w > x["noaa"][0][1] @ w else "noaa"
        print(f"{k}: at {goal[k] / total:.1f} marks a day" + ("" if k in MAIN else " (shown only)"))
        for i in ideas:
            (a, ok), b = x[i], x[against][0]
            live = 100 * (a[3] @ w) / max(a[2] @ w, 1e-9)
            line = f"  {i:14s} right {100 * (a[1] @ w) / goal[k]:5.1f}, where people live {live:5.1f} of 100"
            if i != against:
                d = a[1] - b[1]
                one = lambda j: f"{d[j] @ w[j] / w[j].sum():+.2f} [{', '.join(f'{v:+.2f}' for v in C.between((d[j] @ W[j]) / np.maximum(W[j].sum(0), 1e-9)))}]"
                line += f"; right marks a day over {against} {one(np.arange(len(days)))}, without the 3 biggest days {one(rest)}"
            print(line + ("" if ok else "  (levels don't reach that many)"))


def main(folder, listed, version, scores, *ideas):
    version = int(version)
    days = [d for d in N.there(folder, listed, version) if all(os.path.exists(f"{scores}/{i}/{d}.parquet") for i in ideas)]
    grid = {}
    for i in ideas:
        q = pd.concat([said(folder, scores, i, d, version) for d in days])
        grid |= {(i, k): np.unique(np.quantile(q[k], 1 - np.geomspace(0.1, 0.00002, 60))) for k in MAIN}
    with Pool(int(os.environ.get("PROCESSES", 3))) as p:
        got = p.map(one, [(folder, scores, ideas, d, version, grid) for d in days], chunksize=4)
    n = {k: np.stack([g[0][k] for g in got], -1) for k in got[0][0]}
    rep = {k: np.array([g[1][k] for g in got], float) for k in SHOWN}
    w = np.array([draw_days.weights(days)[d] for d in days]) if version == 2 else np.ones(len(days))
    print(f"Against NOAA's version {version}, {MINUTES} minutes, ranges 99%")
    table(n, rep, days, w, "all")
    if version == 3:
        for title, m in (("2023, version 3 as published", np.array([d < "2024" for d in days])), ("since August 2025, live", np.array([d > "2024" for d in days]))):
            if m.sum() > 3:
                table({k: v[..., m] for k, v in n.items()}, {k: v[m] for k, v in rep.items()}, [d for d, y in zip(days, m) if y], w[m], title)


if __name__ == "__main__":
    main(*sys.argv[1:])
