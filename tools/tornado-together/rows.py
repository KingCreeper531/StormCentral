"""
Rows of any source, and how one source's rows are laid beside another's.

A source is one table (parquet or csv, or a folder of them), a row whenever it says something about a place:
  day    the 12 to 12 UTC day, 2024-05-06
  t      when it could have been known: seconds since 1970 (UTC), upload and calculation included
  lat, lon, east, north    the place at that moment and its motion, m/s
  id     the same for the same storm (may be empty)
  score  the chance, for a path; any other column is an input

`beside` is the only join there is: what did the other source last say within 10 km of here, by now? A new input is one more table
and one more name in join.py's INPUTS.
"""
import collections
import datetime as dt
import glob
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, x) for x in ("../tornado-early", "../tornado-proof", "../tornado-look/v2", "../tornado-look")]
import judge as J  # noqa: E402

NEAR_KM, OLD_S, KM = 10, 600, 111.195
NEED = ["day", "t", "lat", "lon", "east", "north", "score", "id"]
OTHER_NAMES = {"blend": "score", "chance": "score", "p": "score", "time": "t", "seen": "t", "track": "id", "second": "score", "storm": "id"}
# Path 2's table holds one in five of the rows under 0.01, but every right one of them. Whether such a row is there would tell the
# truth, so all of its rows under this go out. Path 1's rows are chosen by its first chance alone, which is known at the time.
FLOOR = 0.01
listed = lambda f: open(os.path.join(HERE, "..", f)).read().split()


def closed():
    """Days that nobody opens: the 120 closed ones, and everything that isn't on the list of free days (off-limits spans, 2026)."""
    return set(listed("tornado-early/closed-days.txt")) | set(listed("tornado-ai/closed-days.txt"))


def allowed(days):
    free, shut = set(listed("tornado-proof/free-days.txt")), closed()
    return sorted(d for d in set(days) if d in free and d not in shut)


def load(path, only=None, at_tornado=True):
    """A source's rows on allowed days only. Rows of closed days are dropped here, before anything is counted."""
    path, _, column = path.partition("#")  # "table.parquet#first": another column as the chance
    files = sorted(glob.glob(f"{path}/*.parquet") + glob.glob(f"{path}/*.csv*")) if os.path.isdir(path) else [path]
    parts = [pd.read_parquet(f) if f.endswith(".parquet") else pd.read_csv(f, dtype={"day": str, "id": str}) for f in files]
    q = pd.concat(parts, ignore_index=True)
    if "known" in q:
        q["t"] = (q.known - pd.Timestamp(0, tz="UTC")).dt.total_seconds()
        if at_tornado:
            q = J.at_tornado(q)  # its places are the storm list's; the tornado is usually behind and to the right (../tornado-proof/place.py)
    if column:
        q = q.assign(score=q[column])
    q = q.rename(columns={a: b for a, b in OTHER_NAMES.items() if a in q and b not in q})
    q["day"] = q.day.astype(str)
    q["id"] = q.id.astype(str) if "id" in q else ""
    ok = set(allowed(q.day.unique()))
    q = q[q.day.isin(ok & set(only) if only is not None else ok)]
    q = q[q.score != 0]  # path 1 writes 0 where that version doesn't score a storm: it says nothing there
    if "stands_for" in q:
        q = q[q.score >= FLOOR]
    return q.reset_index(drop=True)


def beside(a, b, columns, pick="score", km=NEAR_KM, old=OLD_S):
    """
    For each row of a (one day): the values of b's row that holds there now, NaN without one.

    Only b's rows known by then and at most `old` seconds before; of each storm only its last word; moved on with its own motion.
    Among several within `km`, the one with the highest `pick` counts, or the nearest for pick=None. Adds its distance and its age.
    """
    out = np.full((len(a), len(columns) + 2), np.nan)
    if not len(a) or not len(b):
        return out
    b = b.sort_values("t", kind="stable")
    t, la, lo, u, v = (b[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north"))
    after = b.groupby("id").t.shift(-1).to_numpy(float, copy=True)  # when the same storm has its next word
    after[(b.id == "").to_numpy() | np.isnan(after)] = np.inf
    T, A, O = (a[c].to_numpy(float) for c in ("t", "lat", "lon"))
    lo_, hi = np.searchsorted(t, T - old), np.searchsorted(t, T, side="right")
    X = b[columns].to_numpy(float)
    rank = b[pick].to_numpy(float) if pick else None
    for part in np.array_split(np.arange(len(a)), max(1, int((hi - lo_).sum() // 5_000_000) + 1)):
        n = (hi - lo_)[part]
        if not n.sum():
            continue
        i = np.repeat(part, n)
        j = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n) + np.repeat(lo_[part], n)
        k = after[j] > T[i]
        i, j = i[k], j[k]
        d = T[i] - t[j]
        y = (A[i] - la[j]) * KM - v[j] * d / 1000
        x = (O[i] - lo[j]) * KM * np.cos(np.radians(A[i])) - u[j] * d / 1000
        far = np.hypot(x, y)
        k = far <= km
        i, j, far, d = i[k], j[k], far[k], d[k]
        first = np.lexsort((far, *((-rank[j],) if pick else ()), i))
        i, at = np.unique(i[first], return_index=True)
        at = first[at]
        out[i] = np.c_[X[j[at]], far[at], d[at] / 60]
    return out


def fold(day, n=5, block=14):
    """The paths' own folds (tornado-look/v2/train.py, which can't be loaded beside the common judge: both have a judge.py)."""
    return dt.date.fromisoformat(day).toordinal() // block % n


def apart(day, f, days=3):
    d = dt.date.fromisoformat(day)
    return all(fold(str(d + dt.timedelta(days=k))) != f for k in range(-days, days + 1))


def day_weights(days, work):
    """Day → how many open free days it stands for (as tornado-early/learn.py): compare days for themselves, days with four or more
    tornadoes and quiet ones by how many of them were taken."""
    n, same = collections.Counter(q["day"] for q in tornadoes(work)), set(listed("tornado-proof/compare-days.txt"))
    kind = lambda d: "same" if d in same else "rich" if n[d] >= 4 else "quiet"
    every, have = (collections.Counter(map(kind, x)) for x in (allowed(listed("tornado-proof/free-days.txt")), days))
    return {d: every[kind(d)] / have[kind(d)] for d in days}


def tornadoes(work):
    import prepare

    return prepare.tornadoes(work)
