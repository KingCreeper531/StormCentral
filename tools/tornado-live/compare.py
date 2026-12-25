"""
A replay against path 1's own numbers.  python compare.py <folder.rows.parquet> <day> <newer-days.parquet> [<three-days-final.csv.gz>]

Table: the first chance and the network's word, same file and same place (its `second` comes from folds, not from the final files).
Three days: the final chance, made by path 1's whole-day script with exactly the same learned files.
"""
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tornado-proof"))
import judge as J  # noqa: E402

mine, day, table, *final = sys.argv[1:]
a = pd.read_parquet(mine)
a = a[a["first"] >= 0.004]
a = pd.DataFrame({"t": np.ceil(a.up + 30), "lat": a._lat, "lon": a._lon, "east": a._east, "north": a._north, "first": a["first"], "net": a.n_here, "second": a.second})


def beside(theirs, mine, columns, km=0.3):
    """Pairs of rows of the same file at the same place, each used once."""
    out, by = [], dict(tuple(mine.groupby("t")))
    for t, q in theirs.groupby("t"):
        m = by.get(t)
        if m is None:
            continue
        d = np.hypot((q.lat.to_numpy()[:, None] - m.lat.to_numpy()) * 111.2, (q.lon.to_numpy()[:, None] - m.lon.to_numpy()) * 111.2 * np.cos(np.radians(q.lat.to_numpy()))[:, None])
        free = np.ones(len(m), bool)
        for i in range(len(q)):
            j = int(np.argmin(np.where(free, d[i], np.inf)))
            if free[j] and d[i, j] <= km:
                free[j] = False
                out.append([*q.iloc[i][columns], *m.iloc[j][columns]])
    return np.array(out, float).reshape(-1, 2, len(columns))


def tell(name, theirs, mine, columns):
    p = beside(theirs, mine, columns)
    print(f"{day}, {name}: rows there {len(theirs)}, live {len(mine)}, the same file and place {len(p)}")
    for i, c in enumerate(columns):
        x, y = p[:, 0, i], p[:, 1, i]
        k = np.isfinite(x) & np.isfinite(y)
        d = np.abs(x - y)[k]
        if len(d):
            print(f"  {c}: only there {(np.isfinite(x) & ~np.isfinite(y)).sum()}, only live {(~np.isfinite(x) & np.isfinite(y)).sum()}; within 0.001 {100 * (d <= 0.001).mean():.1f} of 100, within 0.02 {100 * (d <= 0.02).mean():.1f}, largest {d.max():.3f}")


b = pd.read_parquet(table)
b = b[b.day.astype(str) == day]
b = b.assign(t=(b.known - pd.Timestamp(0, tz="UTC")).dt.total_seconds())
tell("table", b, a, ["first", "net"])
if final:
    f = pd.read_csv(final[0], dtype={"day": str})
    f = f[f.day == day].assign(t=lambda q: np.ceil(q.t)).rename(columns={"score": "second"})
    tell("final files", f, J.at_tornado(a), ["second"])
