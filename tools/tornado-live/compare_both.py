"""
A replay of version 2 beside the frozen version's rows.   python compare_both.py <out.parquet> <frozen rows.csv> <day> [<from> <to> [<seconds two moments may be apart>]]

Rows are paired by path, moment and place. Then the marks at the strong level, by the common judge's rule. No tornado is read.
"""
import datetime as dt
import json
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tornado-proof"))
import judge as J  # noqa: E402

live, frozen, day, *h = sys.argv[1:]
APART = float(h.pop()) if len(h) == 3 else 1.5
lo, hi = (float(x) for x in h) if h else (0, 24)
with open(os.path.join(HERE, "../tornado-together/version-2/levels.json")) as f:
    LEVELS = json.load(f)
# Sorted as judge.table sorts, because judge.marks answers with row numbers of that order.
b = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
a, f = pd.read_parquet(live), pd.read_csv(frozen, dtype={"day": str, "id": str})
a, f = (q[(q.day == day) & (q.t >= b + lo * 3600) & (q.t < b + hi * 3600)].sort_values(["t", "score", "id"], ascending=[True, False, True], kind="stable").reset_index(drop=True) for q in (a, f))


def pairs(x, y, km=0.3, seconds=APART):
    """Row numbers of the same place at the same moment, each used once, the nearest first."""
    out, t = [], y.t.to_numpy()
    for now, g in x.groupby("t"):
        i0, i1 = np.searchsorted(t, (now - seconds, now + seconds))
        if i0 == i1:
            continue
        z = y.iloc[i0:i1]
        d = np.hypot((g.lat.to_numpy()[:, None] - z.lat.to_numpy()) * 111.2, (g.lon.to_numpy()[:, None] - z.lon.to_numpy()) * 111.2 * np.cos(np.radians(g.lat.to_numpy()))[:, None])
        for k in np.argsort(d, axis=None):
            i, j = np.unravel_index(k, d.shape)
            if d[i, j] == np.inf:
                continue  # one of the two has its partner already
            if not d[i, j] <= km:
                break
            out.append((g.index[i], i0 + j))
            d[i], d[:, j] = np.inf, np.inf
    return np.array(out, int).reshape(-1, 2)


for who in ("one", "two"):
    x, y = (q[q.id.str.startswith(who)] for q in (a, f))
    p = pairs(x, y.reset_index(drop=True))
    d = np.abs(x.score.loc[p[:, 0]].to_numpy(float) - y.score.to_numpy(float)[p[:, 1]])
    print(f"{day} path {who}: rows live {len(x)}, frozen {len(y)}, paired {len(p)}; joined chance within 0.001: {100 * (d <= 0.001).sum() / max(len(y), len(x), 1):.2f} of 100, largest difference {d.max() if len(d) else 0:.3f}")
for name, level in LEVELS.items():
    m = [q.iloc[J.marks(J.table(q), level)].reset_index(drop=True) for q in (a, f)]
    p = pairs(m[0], m[1], km=1 if APART < 2 else 3)
    print(f"{day} marks, {name}: live {len(m[0])}, frozen {len(m[1])}, the same moment and place {len(p)}")
    for who, q, used in (("only live", m[0], p[:, 0]), ("only frozen", m[1], p[:, 1])):
        for r in q.drop(index=used).itertuples():
            print(f"   {who}: {(r.t - b) / 3600:.2f} h, {r.lat:.2f} {r.lon:.2f}, {r.score:.4f}, {r.id}")
if "late" in a and a.late.notna().any():
    x = a.drop_duplicates(["t", "late"]).late.dropna()
    print(f"said after the moment it counts from, seconds: middle {x.median():.0f}, 90 of 100 {x.quantile(0.9):.0f}, most {x.max():.0f}")
