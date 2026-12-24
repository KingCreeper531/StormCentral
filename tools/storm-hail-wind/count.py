"""
Marks, and how many of them are right: the same rules for NOAA's numbers, the simple rule and every idea (DATA.md).

A mark begins when a storm's number reaches a level, and holds 30 or 60 minutes. Meanwhile neither the same storm nor one within
10 km of the mark's moved place begins another; such a storm belongs to the mark from then on. Right: one of its storms gets a
report after it joined and before the mark ends.
"""
import math

import numba as nb
import numpy as np
import pandas as pd

NEAR_KM, KM = 10.0, 111.195
DRAWS, BLOCK_DAYS = 10000, 5
CROWD = 5000  # people within 10 km: where a report can be expected


@nb.njit(cache=True)
def marks(t, lat, lon, east, north, track, score, level, hold, rt, first, found):
    """
    Rows sorted by time. rt: times of the reports, sorted by storm; first[k]: where storm k's begin. found: set to 1 for the reports
    of right marks. → rows at which marks begin, and whether each is right.
    """
    n = len(t)
    begin, right, till, whose = np.empty(n, np.int64), np.zeros(n, np.bool_), np.full(len(first), -1e18), np.zeros(len(first), np.int64)
    m, old = 0, 0
    for i in range(n):
        if score[i] < level:
            continue
        now, k = t[i], track[i]
        if till[k] >= now:
            continue
        while old < m and t[begin[old]] + hold < now:
            old += 1
        c, mine = math.cos(math.radians(lat[i])), -1
        for a in range(old, m):
            j = begin[a]
            d = (now - t[j]) / 1000
            y = (lat[i] - lat[j]) * KM - north[j] * d
            x = (lon[i] - lon[j]) * KM * c - east[j] * d
            if x * x + y * y <= NEAR_KM * NEAR_KM:
                mine = a
                break
        if mine < 0:
            begin[m] = i
            mine = m
            m += 1
        end = t[begin[mine]] + hold
        till[k], whose[k] = end, mine
        for r in range(first[k], first[k + 1] if k + 1 < len(first) else len(rt)):
            if now < rt[r] <= end:
                right[mine] = True
                found[r] = 1
    return begin[:m], right[:m]


class Day:
    """What is needed to count one day: q, its rows in order of time (stormrows.py), and which storm got which report."""

    def __init__(self, q, own, begin):
        q = q.sort_values("_now", kind="stable")
        self.t = q._now.to_numpy(float)
        self.at = [q[c].to_numpy(float) for c in ("_lat", "_lon", "_east")] + [-q._south.to_numpy(float)]
        self.at[2], self.at[3] = np.nan_to_num(self.at[2]), np.nan_to_num(self.at[3])
        self.track, self.crowd, self.order = q._track.to_numpy(np.int64), q._people.to_numpy() >= CROWD, q.index.to_numpy()
        self.own, self.begin = own.sort_values(["track", "t0"]), begin
        self.storms = int(max(self.track.max(initial=0), own.track.max() if len(own) else 0)) + 1

    def count(self, score, levels, kind, minutes):
        """Per level: marks, right ones, both only where people live, and reports found; the last row's end: all reports there are."""
        o = self.own[self.own[kind]]
        rt, k = o.t0.to_numpy(float), o.track.to_numpy()
        first = np.searchsorted(k, np.arange(self.storms))
        out = np.zeros((5, len(levels)))
        s = np.nan_to_num(np.asarray(score, float)[self.order], nan=-1e9)
        near = np.flatnonzero(s >= levels.min())
        cut = [x[near] for x in (self.t, *self.at, self.track, s)]
        for i, h in enumerate(levels):
            f = np.zeros(len(rt), np.int8)
            b, r = marks(*cut, h, minutes * 60.0, rt, first, f)
            c = self.crowd[near][b]
            out[:, i] = len(b), r.sum(), c.sum(), (r & c).sum(), len(np.unique(o.row.to_numpy()[f > 0]))
        return out


def draws(days, seed=1):
    """How often each day comes up when blocks of 5 days in a row are drawn again (tornado-proof/judge.py's way)."""
    b = np.array([pd.Timestamp(d).toordinal() // BLOCK_DAYS for d in days])
    names, which = np.unique(b, return_inverse=True)
    return np.random.default_rng(seed).multinomial(len(names), np.full(len(names), 1 / len(names)), DRAWS)[:, which].astype(np.float32).T


def at_marks(n, w, goal):
    """n: what × level × day. Everything per day at the level that makes `goal` marks (weighted sum); between two levels in proportion."""
    m = n[0] @ w
    k = np.flatnonzero(m >= goal)
    if not len(k):
        return n[:, 0], False
    a = k[-1]
    b = min(a + 1, len(m) - 1)
    f = 0 if m[a] == m[b] else (m[a] - goal) / (m[a] - m[b])
    return n[:, a] * (1 - f) + n[:, b] * f, True


def between(x, r=99):
    return [float(v) for v in np.nanpercentile(x, [(100 - r) / 2, (100 + r) / 2])]


def levels(scores, most=60, low=0.0):
    """Levels spread over the numbers that matter: quantiles, denser at the top."""
    s = np.concatenate([np.asarray(x, float)[np.nan_to_num(x) > low] for x in scores])
    return np.unique(np.quantile(s, 1 - np.geomspace(0.6, 0.0004, most)))
