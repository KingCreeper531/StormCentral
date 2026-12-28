"""
The join, by itself: both paths' rows of a day → one list. The same sums as ../rows.py (beside, fold), ../join.py (table, columns) and
../version2.py (line), without anything that knows an outcome. test_joined.py lays both beside each other.
"""
import datetime as dt

import numpy as np
import pandas as pd

NEAR_KM, OLD_S, KM, LOWEST = 10, 600, 111.195, 1e-4
NEED = ["day", "t", "lat", "lon", "east", "north", "score", "id"]


def fold(day, n=5, block=14):
    return dt.date.fromisoformat(day).toordinal() // block % n


def beside(a, b):
    """For each row of a (one day): the chance of b's row that holds there now, NaN without one. Only rows known by then and at most ten
    minutes before, of each storm only its last word, moved on with its own motion; within 10 km the highest chance counts."""
    out = np.full(len(a), np.nan)
    if not len(a) or not len(b):
        return out
    b = b.sort_values("t", kind="stable")
    t, la, lo, u, v, p = (b[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north", "score"))
    after = b.groupby("id").t.shift(-1).to_numpy(float, copy=True)  # when the same storm has its next word
    after[(b.id == "").to_numpy() | np.isnan(after)] = np.inf
    T, A, O = (a[c].to_numpy(float) for c in ("t", "lat", "lon"))
    first, last = np.searchsorted(t, T - OLD_S), np.searchsorted(t, T, side="right")
    for part in np.array_split(np.arange(len(a)), max(1, int((last - first).sum() // 5_000_000) + 1)):
        n = (last - first)[part]
        if not n.sum():
            continue
        i = np.repeat(part, n)
        j = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n) + np.repeat(first[part], n)
        k = after[j] > T[i]
        i, j = i[k], j[k]
        d = T[i] - t[j]
        y = (A[i] - la[j]) * KM - v[j] * d / 1000
        x = (O[i] - lo[j]) * KM * np.cos(np.radians(A[i])) - u[j] * d / 1000
        far = np.hypot(x, y)
        k = far <= NEAR_KM
        i, j, far = i[k], j[k], far[k]
        order = np.lexsort((far, -p[j], i))
        i, at = np.unique(i[order], return_index=True)
        out[i] = p[j[order[at]]]
    return out


def chance(one, two, line):
    """A row's own chance and the other path's (NaN: silent) → one chance, by the frozen line of the day's fold."""
    x = []
    for v in (one, two):
        here, v = np.isfinite(v), np.clip(v, LOWEST, 1 - LOWEST)
        x += [np.where(here, np.log(v / (1 - v)), 0), here]
    z = ((np.stack(x, 1).astype(float) - line["mean"]) / line["sd"]) @ np.array(line["weights"]) + line["constant"]
    return 1 / (1 + np.exp(-z))


def join(one, two, day, folds):
    """All rows of both paths on one day, each with its joined chance; ids say which path a row is from."""
    line = folds[fold(day)]
    a, b = beside(one, two), beside(two, one)
    p = [chance(one.score.to_numpy(float), a, line), chance(b, two.score.to_numpy(float), line)]
    return pd.concat([q[NEED].assign(score=s, id=name + " " + q.id.astype(str)) for name, q, s in zip(("one", "two"), (one, two), p)], ignore_index=True)
