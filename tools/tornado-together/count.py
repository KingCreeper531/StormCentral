"""
Counts lists of marks by the common judge's own functions, any number of lists on the same days, each at the same number of marks a day.
"""
import math
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows  # noqa: F401  (sets the path)
import judge as J

WHAT = ("marks", "right", "early", "found", "ef2")  # early: right, and before a warning or without one
GOALS = (1, 2.7, 5, 8)  # 2.7 decides
J.DRAWS = 10_000
KEEP = 60


def cut(q, days):
    n = KEEP * days * 6
    return q if len(q) <= n else q[q.score >= np.partition(q.score.to_numpy(), -n)[-n]]


def one(a):
    import shapely

    day, q, grid, tor, war = a
    b, x, points = J.prepare.run.begins(day), J.table(q), J.path(tor)
    out, seen = np.zeros((5, len(grid))), {}
    for k, h in enumerate(grid):
        got = set()
        for i in J.marks(x, h):
            if i not in seen:
                r, free = J.right(x, i, points), False
                if r:
                    t, spots = x[0][i], [(x[2][i], x[1][i])] + [(tor[j]["lon"], tor[j]["lat"]) for j in r]
                    free = not any(w["t0"] <= t < w["t1"] and any(shapely.contains_xy(w["area"], *s) for s in spots) for w in war)
                seen[i] = r, free
            r, free = seen[i]
            if b <= x[0][i] < b + 86400:
                out[:3, k] += 1, bool(r), free
            got |= {j for j in r if tor[j]["day"] == day}
        out[3:, k] = len(got), sum(tor[j]["ef"] >= 2 for j in got)
    return out


class Truth:
    def __init__(self, work):
        self.tor, self.war = J.prepare.tornadoes(work), J.prepare.warnings(work)

    def near(self, day):
        b = J.prepare.run.begins(day)
        ok = lambda x: x["t1"] > b - 7200 and x["t0"] < b + 93600
        return [x for x in self.tor if ok(x)], [w for w in self.war if ok(w)]


class Counted:
    """One list, counted on every day at 90 thresholds, closer together where marks are few. n: what × threshold × day."""

    def __init__(self, truth, days, q, processes=4):
        q = cut(q[q.day.isin(set(days))], len(days))
        self.days = days
        self.grid = np.unique(np.quantile(q.score, 1 - np.geomspace(1, 2e-4, 90))) if len(q) else np.array([1.0])
        by, none = dict(tuple(q.groupby("day"))), q[:0]
        with Pool(processes) as p:
            self.n = np.stack(p.map(one, [(d, by.get(d, none), self.grid, *truth.near(d)) for d in days], chunksize=2), 2)
        tor = [[x for x in truth.near(d)[0] if x["day"] == d] for d in days]
        self.all = np.array([[len(x), sum(y["ef"] >= 2 for y in x)] for x in tor], float).T

    def at(self, goal, W):
        """What × draw, a day, at `goal` marks a day in every draw (the threshold is moved to it)."""
        m = self.n @ W / W.sum(0)
        out = np.zeros((5, W.shape[1]))
        for j in range(W.shape[1]):
            k = np.interp(-goal, -m[0, :, j], np.arange(m.shape[1]))
            a = int(k)
            c = min(a + 1, m.shape[1] - 1)
            out[:, j] = m[:, a, j] * (1 - k + a) + m[:, c, j] * (k - a)
        return out


def compare(res, weights, goals=GOALS, base=None, without=()):
    """Rows of numbers: each list at each goal, with the 90% range over blocks of 5 days and the difference to the base list."""
    first = next(iter(res.values()))
    keep = np.array([d not in set(without) for d in first.days])
    days = [d for d in first.days if d not in set(without)]
    w = np.array([weights[d] for d in days])[:, None]
    W = np.c_[w, J.draws(days) * w]
    W = W[:, W.sum(0) > 0]
    pct = lambda x: [round(float(v), 1) for v in np.nanpercentile(x, [5, 95])]
    out = []
    for g in goals:
        ref = None
        for name, c in ([(base, res[base])] if base else []) + [(k, v) for k, v in res.items() if k != base]:
            s = object.__new__(Counted)
            s.n, s.all = c.n[..., keep], c.all[:, keep]
            m = s.at(g, W)
            T = s.all @ W / W.sum(0)
            with np.errstate(all="ignore"):
                right, early, found, ef2 = 100 * m[1] / m[0], 100 * m[2] / m[1], 100 * m[3] / T[0], 100 * m[4] / T[1]
            r = {"list": name, "marks": round(float(m[0, 0]), 2), "right": round(right[0], 1), "right_range": pct(right[1:]), "found": round(found[0], 1), "ef2": round(ef2[0], 1), "early": round(early[0], 1)}
            if ref is None:
                ref = m
            else:
                d = 100 * (m[1] - ref[1]) / g
                r |= {"more_right": round(d[0], 1), "more_right_range": pct(d[1:]), "more_right_99": [round(float(v), 1) for v in np.nanpercentile(d[1:], [0.5, 99.5])], "more_right_995": [round(float(v), 1) for v in np.nanpercentile(d[1:], [0.25, 99.75])]}
            out.append(r)
    return pd.DataFrame(out)


def shown(t):
    f = lambda r: f"[{r[0]}, {r[1]}]" if isinstance(r, list) else ""
    lines = ["| list | marks a day | right of 100 | found | EF2+ | before or without a warning, of 100 right | right of 100 more than the first |", "|---|---|---|---|---|---|---|"]
    for r in t.to_dict("records"):
        more = "" if r.get("more_right") is None or r.get("more_right") != r.get("more_right") else f"{r['more_right']:+} {f(r['more_right_range'])}, 99%: {f(r['more_right_99'])}, 99.5%: {f(r['more_right_995'])}"
        lines.append(f"| {r['list']} | {r['marks']} | {r['right']} {f(r['right_range'])} | {r['found']} | {r['ef2']} | {r['early']} | {more} |")
    return "\n".join(lines)
