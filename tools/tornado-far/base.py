"""
Path 1's storms (branch tornado-tables, storms/newer-days.parquet) before the common judge's rules for marks, and what counts here:
right marks and early right marks at the same number of marks a day, everywhere and at far storms only.
"""
import importlib.util
import os
import pickle
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, "..")
sys.path[:0] = [os.path.join(TOOLS, "tornado-look", "v2"), os.path.join(TOOLS, "tornado-look"), os.path.join(TOOLS, "tornado-proof")]
_spec = importlib.util.spec_from_file_location("common_judge", os.path.join(TOOLS, "tornado-proof", "judge.py"))
J = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(J)
import objects as O  # noqa: E402
import train as T  # noqa: E402

RATES = (0.7, 1.4, 2.7, 5, 8)


def words(f):
    with open(f) as x:
        return x.read().split()


def open_days():
    r = lambda f: set(words(os.path.join(TOOLS, f)))
    return r("tornado-proof/free-days.txt") - r("tornado-proof/compare-days.txt") - r("tornado-ai/closed-days.txt")


def storms(work, which="newer"):
    """The table with t (seconds) and the list of its days; stops if a day isn't open."""
    d, days = pd.read_parquet(f"{work}/t/storms_{which}-days.parquet"), words(f"{work}/t/storms_{which}-days.txt")
    if set(days) - open_days():
        raise SystemExit("days that aren't open")
    d["day"] = d.day.astype(str)
    d["t"] = d.known.dt.tz_convert(None).astype("datetime64[ms]").astype("int64") / 1000
    return d.sort_values(["day", "t"], kind="stable").reset_index(drop=True), sorted(days)


def tornadoes(work, days):
    days = set(days)
    return [q for q in O.tornadoes(work) if q["day"] in days]


class Marks:
    """The marks of one score at every number of marks a day."""

    def __init__(self, d, days, score):
        self.days, self.at = days, {x: i for i, x in enumerate(days)}
        s = np.asarray(score, float)
        keep = s >= np.sort(pd.Series(s).groupby([d.day.to_numpy(), d.storm.to_numpy()]).max().to_numpy())[::-1][: 60 * len(days)][-1]
        self.parts = []
        for day, g in d[keep].assign(score=s[keep]).groupby("day", sort=False):
            g = g.sort_values(["t", "score", "storm"], ascending=[True, False, True], kind="stable")
            q = (*(g[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north", "score")), g.storm.astype(str).tolist())
            b = O.begins(day)
            self.parts.append((self.at[day], q, g.index.to_numpy(), (q[0] >= b) & (q[0] < b + 86400)))
        self.s = s
        self.done = {}

    def level(self, h):
        """Row numbers of the marks at a threshold, and their day."""
        if h not in self.done:
            k, w = [], []
            for i, q, idx, inside in self.parts:
                m = np.array(J.marks(q, h), int)
                m = m[inside[m]] if len(m) else m
                k.append(idx[m]), w.append(np.full(len(m), i))
            self.done[h] = np.concatenate(k), np.concatenate(w)
        return self.done[h]

    def rate(self, a_day):
        """The marks at so many a day (nearest threshold that isn't over it)."""
        goal, lo, hi = a_day * len(self.days), 0, len(self.s) - 1
        if not hasattr(self, "sorted"):
            self.sorted = np.sort(self.s)
        while hi - lo > 3:
            m = (lo + hi) // 2
            lo, hi = (m, hi) if len(self.level(self.sorted[m])[0]) > goal else (lo, m)
        return self.level(self.sorted[hi])


def per_day(marks, value, n):
    k, w = marks
    return np.bincount(w, np.asarray(value, float)[k], minlength=n)


def difference(a, b, W, big=None):
    """Sum of the difference and its 90% range over blocks of 5 days; without the biggest day if asked."""
    x = a - b
    if big is not None:
        x = x.copy()
        x[big] = 0
    lo, hi = np.percentile(x @ W, [5, 95])
    return f"{x.sum():+.0f} ({lo:.0f} to {hi:.0f})"
