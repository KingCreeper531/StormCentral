"""
Counts marks on every storm NOAA outlines, by version 1's rules (score.py there): a mark begins when a source reaches its
threshold and holds 30 minutes, right when a tornado is within 10 km from 5 minutes before to 30 minutes after.
"""
import os
import sys

import numpy as np

import objects as O

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import score as S  # noqa: E402

GRID = np.unique(np.r_[np.arange(0.01, 0.1, 0.005), np.arange(0.1, 0.4, 0.01), np.arange(0.4, 0.96, 0.02)].round(4))


def ids(hits):
    """Storm → [(tornado, moments)] as a function of a mark's storm and time."""
    def right(k, t):
        return [i for i, x in hits.get(k, ()) if ((x >= t - O.BEFORE) & (x <= t + O.AFTER)).any()]

    return right


def marks(D, value, when, threshold):
    """[(storm, time)] at which marks begin."""
    out = []
    on = np.flatnonzero(value >= threshold)
    last, held = -1, 0.0
    for i in on:
        k = D.track[i]
        if k != last or when[i] > held + S.HOLDS:
            out.append((int(k), float(when[i])))
            last, held = k, when[i]
    return out


def day(D, tornadoes, value, when, grid=GRID):
    """Marks, right marks, tornadoes found, of EF2 and stronger, per threshold; and each found tornado's first right mark."""
    D.hits = D.hits(tornadoes)
    return counted(D, tornadoes, value, when, grid)


def counted(D, tornadoes, value, when, grid=GRID):
    """The same with D.hits already looked up."""
    right = ids(D.hits)
    ef = {q["id"]: q["ef"] for q in tornadoes if q["day"] == D.day}
    n, first = np.zeros((4, len(grid))), []
    for j, th in enumerate(grid):
        f = {}
        for k, t in marks(D, value, when, th):
            r = right(k, t)
            if D.b <= t < D.b + 86400:
                n[0, j] += 1
                n[1, j] += bool(r)
            for i in r:
                if i in ef:
                    f[i] = min(f.get(i, np.inf), t)
        n[2, j], n[3, j] = len(f), sum(ef[i] >= 2 for i in f)
        first.append(f)
    return n, first


class Result:
    def __init__(self, days, parts, tornadoes, grid=GRID):
        """parts: day → what `day` gave."""
        self.days, self.grid = days, grid
        self.n = np.stack([parts[d][0] for d in days], 2)
        self.first = [{i: t for d in days for i, t in parts[d][1][j].items()} for j in range(len(grid))]
        self.tornadoes = [q for q in tornadoes if q["day"] in set(days)]
        self.all, self.strong = S.total(self.tornadoes, days), S.total(self.tornadoes, days, 2)
        self.w = S.draws(len(days)).T

    def row(self, j):
        m, r, a, e = self.n[:, j]
        pct = lambda a, b: round(float(S.share(a, b)), 1)
        lead = S.ahead(self.first[j], self.tornadoes)
        w = self.w
        return {
            "threshold": float(self.grid[j]), "marks_a_day": round(m.mean(), 2), "right": pct(r.sum(), m.sum()), "right_range": S.between(S.share(r @ w, m @ w)),
            "found": pct(a.sum(), self.all.sum()), "found_range": S.between(S.share(a @ w, self.all @ w)), "ef2": f"{int(e.sum())} of {int(self.strong.sum())}",
            "minutes_ahead": round(float(np.median(lead)), 1) if len(lead) else None,
        }  # fmt: skip

    def at(self, found=None, marks=None):
        """The highest threshold that finds so many of 100, or makes at least so many marks a day."""
        have = S.share(self.n[2].sum(1), self.all.sum()) if found is not None else self.n[0].mean(1)
        ok = np.flatnonzero(have >= (found if found is not None else marks))
        return int(ok[-1]) if len(ok) else int(np.argmax(have))
