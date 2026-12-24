"""
The one test: idea 4 against path 1's second chance on days not looked at before.

  python final.py <work> <joined.parquet,…> <joined.parquet with volumes' first scans only,…>
"""
import glob
import sys

import numpy as np
import pandas as pd
import shapely

import base as B
import gate as G
import together as M
import train as T

BEHIND_KM, RIGHT_KM, KM = 5.0, 3.7, 111.195  # tools/tornado-proof, judge version 4


def at_tornado(d):
    v = np.hypot(d.east, d.north)
    e, n = (np.where(v > 1, x / np.maximum(v, 1e-6), 0) for x in (d.east, d.north))
    lon = d.lon + (RIGHT_KM * n - BEHIND_KM * e) / (KM * np.cos(np.radians(d.lat)))
    return d.assign(lon=lon, lat=d.lat - (BEHIND_KM * n + RIGHT_KM * e) / KM)


def second_draw(d, x, cols, seed=1):
    """The same regression learned from days drawn with putting back."""
    x, y, day = M.fill(x, cols), d.right.to_numpy(), d.day.to_numpy()
    f, ok = G.folds(day)
    u, k = np.unique(day, return_inverse=True)
    n = np.random.default_rng(seed).multinomial(len(u), np.full(len(u), 1 / len(u)))[k]
    out = np.full(len(y), np.nan)
    for j in range(5):
        i = np.repeat(np.flatnonzero(ok[:, j]), n[ok[:, j]])
        out[f == j] = T.Line(x[i], y[i], c=1.0).predict(x[f == j])
    return out


class Count:
    def __init__(self, work, d, days, moved):
        self.d = (at_tornado(d) if moved else d).reset_index(drop=True)
        self.days, tor = days, B.O.tornadoes(work)
        near = {x: [q for q in tor if q["t1"] > B.O.begins(x) - 7200 and q["t0"] < B.O.begins(x) + 93600] for x in days}
        self.near = {x: (l, B.J.path(l)) for x, l in near.items()}
        self.q = [self.d[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north")]
        self.tor = np.array([sum(q["day"] == x for q in near[x]) for x in days])
        lo, hi = B.O.begins(days[0]) - 7200, B.O.begins(days[-1]) + 93600
        self.war = [w for w in B.J.truth.warnings(sorted(glob.glob(f"{work}/warn/*.zip"))) if lo < w["t1"] and w["t0"] < hi]
        self.seen = {}
        blocks = np.array([pd.Timestamp(x).toordinal() // 5 for x in days])
        names, which = np.unique(blocks, return_inverse=True)
        self.W = np.random.default_rng(1).multinomial(len(names), np.full(len(names), 1 / len(names)), 10000)[:, which].astype(float).T
        self.far = (d.km_radar > 100).to_numpy()

    def verdict(self, i):
        """(tornadoes a mark is right about, before a warning or without one?)"""
        if i not in self.seen:
            l, pt = self.near[self.d.day.iat[i]]
            r = B.J.right(self.q, i, pt)
            free = False
            if r:
                t, spots = self.q[0][i], [(self.q[2][i], self.q[1][i])] + [(l[k]["lon"], l[k]["lat"]) for k in r]
                free = not any(w["t0"] <= t < w["t1"] and any(shapely.contains_xy(w["area"], *s) for s in spots) for w in self.war)
            self.seen[i] = [l[k]["id"] for k in r if l[k]["day"] == self.d.day.iat[i]], bool(r), free
        return self.seen[i]

    def of(self, marks):
        k, w = marks
        v = [self.verdict(int(i)) for i in k]
        n = len(self.days)
        c = lambda a: np.bincount(w, np.asarray(a, float), minlength=n)
        return {"right": c([b for _, b, _ in v]), "early": c([e for *_, e in v]), "far": c([b and f for (_, b, _), f in zip(v, self.far[k])]), "marks": len(k), "found": len({x for f, *_ in v for x in f})}

    def show(self, scores, rates=B.RATES):
        m = {k: B.Marks(self.d, self.days, s) for k, s in scores.items()}
        three = np.argsort(-self.tor, kind="stable")[:3]
        for r in rates:
            ref = None
            for name, x in m.items():
                a = self.of(x.rate(r))
                text = f"  {r:3.1f} {name:28s} {a['marks']} marks, {a['right'].sum():.0f} right, {a['found']} of {self.tor.sum()} found, {a['early'].sum():.0f} early, {a['far'].sum():.0f} right far"
                if ref is None:
                    ref = a
                else:
                    for what in ("right", "early", "far"):
                        z = a[what] - ref[what]
                        s = z @ self.W
                        text += f" | {what} {z.sum():+.0f}, 90% {np.percentile(s, 5):.0f} to {np.percentile(s, 95):.0f}, 99% {np.percentile(s, 0.5):.0f} to {np.percentile(s, 99.5):.0f}, without the three biggest days {np.delete(z, three).sum():+.0f}"
                print(text, flush=True)


if __name__ == "__main__":
    work, joined, first = sys.argv[1:]
    listed = f"{work}/t/storms_newer-days.txt"
    d, days, x = M.table(work, listed, joined)
    x1 = M.table(work, listed, first)[2]
    cols = M.ONE + M.ALL
    s = {"path 1": d.second.to_numpy(float), "idea 4": M.chance(d, x, cols), "idea 4, second draw": second_draw(d, x, cols), "idea 4, volumes' first scans": M.chance(d, x1, cols), "idea 1 alone": M.chance(d, x, M.ONE)}
    other = sorted(B.words("other-days.txt"))
    for title, use, moved, names in (("THE TEST: the 80 days, moved places", other, True, list(s)), ("the 80 days, the table's places", other, False, list(s)[:2]), ("all 140 days, moved places", sorted(days), True, list(s)[:2])):
        k = d.day.isin(set(use)).to_numpy()
        c = Count(work, d[k], use, moved)
        print(f"\n{title}: {len(use)} days, {c.tor.sum()} tornadoes")
        c.show({n: s[n][k] for n in names})
