"""
Does the moving window give the numbers of path 1's whole-day tables?  python same.py <work> <day> [every so many files]

The work folder holds ps/ and lists/ (fetch.py, lists.py). Whole day: chains.build once. Window: only what was known at each file's upload.
"""
import resource
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import window as W

work, day, every = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 12


def part(a):
    n, ups = a
    D = W.O.Day(f"{work}/ps", day, 1800)
    raw = pd.concat([pq.read_table(f"{work}/ps/{d}.parquet").to_pandas() for d in (day, str(W.dt.date.fromisoformat(day) + W.dt.timedelta(1)))])
    by = dict(tuple(raw.groupby("t")))
    lists = pd.read_parquet(f"{work}/lists/{day}.parquet")
    now, got, cost = W.Now(f"/dev/shm/live-{n}"), [], []
    for t, up in ups:
        now.lists = lists[(lists.t + W.chains.LIST_S <= up) & (lists.t > up - W.LISTS_S)]
        now.ps = {f[0]: (f[1], W.pa.Table.from_pandas(by[f[0]][W.EMPTY.names], schema=W.EMPTY, preserve_index=False) if f[0] in by else W.EMPTY.empty_table()) for f in D.files if up - W.PS_S < f[0] and f[1] <= up}
        a = time.time()
        q = now.rows(up)
        cost.append(time.time() - a)
        if q is not None:
            got.append(q)
    return got, cost, resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024


if __name__ == "__main__":
    whole = W.chains.build(work, day, []).to_pandas()
    ups = sorted({(t, u) for t, u in zip(whole._t, whole._up)})[::every]
    with Pool(4) as p:
        r = p.map(part, [(i, ups[i::4]) for i in range(4)])
    q = pd.concat([x for g, _, _ in r for x in g], ignore_index=True)
    cost = np.concatenate([c for _, c, _ in r])
    w = whole[whole._t.isin([t for t, _ in ups])]
    key = lambda d: [d._t, (d._lat * 1000).round().astype(int), (d._lon * 1000).round().astype(int)]
    m = w.assign(a=1).merge(q.assign(b=1), left_on=key(w), right_on=key(q), how="outer", suffixes=("", "_w"))
    both = m[(m.a == 1) & (m.b == 1)]
    print(day, "files", len(ups), "| rows whole", len(w), "window", len(q), "in both", len(both), "| seconds a file", round(cost.mean(), 2), "at most", round(cost.max(), 2), "| MB", max(x[2] for x in r))
    off = {}
    for c in whole.columns:
        if c in ("_track", "_y", "_id"):
            continue
        x, y = both[c].to_numpy(float), both[c + "_w"].to_numpy(float)
        bad = ~(np.isclose(x, y, rtol=1e-4, atol=1e-5) | (np.isnan(x) & np.isnan(y)))
        if bad.any():
            off[c] = int(bad.sum())
    print("  columns with a difference (rows):", dict(sorted(off.items(), key=lambda v: -v[1])) or "none")
