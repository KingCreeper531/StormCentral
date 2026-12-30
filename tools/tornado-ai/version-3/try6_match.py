"""
The package's brake (PACKAGE.md): which row of version 2 gets which numbers. No outcome is read.

  RADAR=… python try6_match.py <version-2-rows-308.parquet> <work folder of the frozen chain> <out.parquet>

Out: version 2's rows, the 30 numbers, lat31, lon31 moved on to the row's time, and which radar-only row they come from (storm31, row31, age31, km31).
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

sys.path.insert(0, os.environ["RADAR"])
import rows as R  # noqa: E402
import stand_in as S  # noqa: E402
from ideas import NUMBERS  # noqa: E402

NEAR, OLD, KM = 10, 600, 111.195


def move(lat, lon, east, north, s):
    la = lat + north * s / 1000 / KM
    return la, lon + east * s / 1000 / (KM * np.cos(np.radians(lat)))


def day(a):
    q, work, d = a
    q = q.reset_index(drop=True)
    got = pd.DataFrame(np.nan, q.index, [*NUMBERS, "lat31", "lon31", "storm31", "row31", "age31", "km31"])
    f = f"{work}/second/second/{d}.parquet"
    if os.path.exists(f) and len(q):
        # the radar-only list as it speaks: rows of a first chance of 0.004 and more, at the place where the storm's tornado usually is
        w = pd.read_parquet(f, columns=["row"])
        b = S.J.at_tornado(pd.read_parquet(f"{work}/rows/{d}.parquet", columns=["storm", "t", "lat", "lon", "east", "north"]).iloc[w.row].reset_index(drop=True))
        b = b.assign(row=w.row.to_numpy(), t=b.t + R.CALC_S)
        i = pd.read_parquet(f"{work}/ideas/{d}.parquet") if os.path.exists(f"{work}/ideas/{d}.parquet") else None
        i = i.set_index("row")[[*NUMBERS, "lat31", "lon31"]] if i is not None and len(i) else None
        b = b.sort_values("t", kind="stable").reset_index(drop=True)
        t, storm = b.t.to_numpy(float), b.storm.to_numpy()
        la, lo, e, n = (b[c].to_numpy(float) for c in ("lat", "lon", "east", "north"))
        for k, (T, A, O) in enumerate(zip(q.t, q.lat, q.lon)):
            j = np.arange(np.searchsorted(t, T - OLD), np.searchsorted(t, T, side="right"))
            if not len(j) or i is None:
                continue
            j = j[len(j) - 1 - np.unique(storm[j][::-1], return_index=True)[1]]  # each storm's newest row
            y, x = move(la[j], lo[j], e[j], n[j], T - t[j])
            km = np.hypot((y - A) * KM, (x - O) * KM * np.cos(np.radians(A)))
            m = int(km.argmin())
            r = int(b.row[j[m]])
            if km[m] > NEAR or r not in i.index:  # nobody near, or a storm too weak for a look
                continue
            v = i.loc[r]
            y, x = move(v.lat31, v.lon31, e[j[m]], n[j[m]], T - t[j[m]])
            got.iloc[k] = [*v[NUMBERS], y, x, storm[j[m]], r, T - t[j[m]], km[m]]
    return pd.concat([q, got], axis=1)


if __name__ == "__main__":
    rows, work, out = sys.argv[1:]
    q = pd.read_parquet(rows)
    q["n"] = np.arange(len(q))  # a few rows share day, time and id
    with Pool(4) as p:
        o = pd.concat(p.map(day, [(g, work, d) for d, g in q.groupby("day")], chunksize=1), ignore_index=True)
    o.to_parquet(out, index=False)
    on = o.score >= 0.11746
    print(len(o), "rows,", on.sum(), "from the border on; with numbers, of 100:", round(100 * o.row31[on].notna().mean(), 1), "with place 31:", round(100 * o.lat31[on].notna().mean(), 1))
    print("path 1:", round(100 * o.row31[on & o.id.str.startswith("one")].notna().mean(), 1), "path 2:", round(100 * o.row31[on & o.id.str.startswith("two")].notna().mean(), 1))
