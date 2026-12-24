"""
Are marks 10 to 25 km from a missed tornado more than chance? (PLAN.md, the last count)

  python off.py <code> <work> <sorted.parquet> <path 1 newer> <path 1 older> <path 2 folder> <days.txt>
"""
import sys

import numpy as np
import pandas as pd

code, work, file, newer, older, two, listed = sys.argv[1:8]
sys.path.insert(0, f"{code}/tornado-together")
import rows  # noqa: E402
import count as C  # noqa: E402
import differ  # noqa: E402
import judge as J  # noqa: E402
import sort as S  # noqa: E402

DRAWS = 5000


def offsets(marks, lat, lon, t0):
    """Per mark: km east and north from it, moved on to t0, to the place; minutes from its beginning to t0."""
    w = t0 - marks[:, 0]
    n = (lat - marks[:, 1]) * J.KM - marks[:, 4] * w / 1000
    e = (lon - marks[:, 2]) * J.KM * np.cos(np.radians(lat)) - marks[:, 3] * w / 1000
    return e, n, w / 60


def verdict(marks, lat, lon, t0):
    """1: a mark 10 to 25 km off in time (and none 30 to 90 minutes early at the place, as in why.py); 0: not; -1: a mark there in time."""
    if not len(marks):
        return 0
    e, n, w = offsets(marks, lat, lon, t0)
    d, now = np.hypot(e, n), (w >= -5) & (w <= 30)
    if ((d <= 10) & now).any():
        return -1
    return int(((d > 10) & (d <= 25) & now).any() and not ((d <= 10) & (w > 30) & (w <= 90)).any())


if __name__ == "__main__":
    t = pd.read_parquet(file).reset_index(drop=True)
    days = open(listed).read().split()
    truth, b2, marks = C.Truth(work), rows.load(two, days), {}
    for g, table in (("new", newer), ("old", f"{older}#first")):
        ds = [d for d in days if (d >= "2023") == (g == "new")]
        w_ = rows.day_weights(ds, work)
        W = np.array([w_[d] for d in ds])
        for q in (rows.load(table, ds), b2[b2.day.isin(ds)]):
            h = differ.threshold(C.Counted(truth, ds, q), W, 2.7)
            for d, x in q.groupby("day"):
                z = J.table(x)
                marks.setdefault(d, []).extend([z[k][i] for k in range(5)] for i in J.marks(z, h))
    marks = {d: np.array(v, float).reshape(-1, 5) for d, v in marks.items()}
    none = np.zeros((0, 5))
    r = np.random.default_rng(1)
    for name, m in (("missed lines with a trace", t[t.missed & t.trace & (t.type == "line")]), ("all missed with a trace", t[t.missed & t.trace])):
        real, swaps, had = [], [], 0
        for x in m.itertuples():
            k = marks.get(x.day, none)
            v = verdict(k, x.lat, x.lon, x.t0)
            had += v == 1
            o = t[(t.day == x.day) & (abs(t.t0 - x.t0) >= 1800)]
            o = o[np.hypot((o.lat - x.lat) * J.KM, (o.lon - x.lon) * J.KM * np.cos(np.radians(x.lat))) <= 500]
            s = np.array([verdict(k, x.lat, x.lon, y) for y in o.t0])
            s = s[s >= 0]
            if len(s):
                real.append(v == 1)
                swaps.append(s)
        null = sum(s[r.integers(len(s), size=DRAWS)] for s in swaps)
        print(f"{name}: {len(m)}, {had} with a mark 10 to 25 km off; {len(real)} have a partner, {sum(real)} of them; swapped {null.mean():.1f} [90%: {np.percentile(null, 5):.0f} to {np.percentile(null, 95):.0f}; 99 of 100 draws at most {np.percentile(null, 99):.0f}], draws as high or higher {100 * (null >= sum(real)).mean():.1f} of 100")
        near, far, along, right = [], [], [], []
        for x in m.itertuples():
            k = marks.get(x.day, none)
            e, n, w = offsets(k, x.lat, x.lon, x.t0)
            d, now = np.hypot(e, n), (w >= -5) & (w <= 30)
            a, b = now & (d > 10) & (d <= 25), now & (d > 25) & (d <= 40)
            near.append(a.sum())
            far.append(b.sum())
            for i in np.flatnonzero(a):
                v = np.hypot(k[i, 3], k[i, 4])
                if v > 1:
                    along.append((e[i] * k[i, 3] + n[i] * k[i, 4]) / v)
                    right.append((e[i] * k[i, 4] - n[i] * k[i, 3]) / v)
        near, far = np.array(near, float), np.array(far, float)
        D = S.draws(m.day, 5000)
        f = (40**2 - 25**2) / (25**2 - 10**2)
        ratio = (D @ near) / np.maximum(D @ far, 1e-9) * f
        print(f"   marks in the ring 10 to 25 km {near.sum():.0f}, 25 to 40 km {far.sum():.0f}; for the same area {near.sum() / far.sum() * f:.2f} times as many [90%: {np.percentile(ratio, 5):.2f} to {np.percentile(ratio, 95):.2f}]")
        print(f"   the tornado seen from the mark, km, quarter / middle / three quarters: ahead {np.percentile(along, [25, 50, 75]).round(1)}, to the right {np.percentile(right, [25, 50, 75]).round(1)}")
        # Added after the count: are these marks right about another tornado?
        n = other = 0
        for x in m.itertuples():
            k = marks.get(x.day, none)
            if verdict(k, x.lat, x.lon, x.t0) != 1:
                continue
            e, o, w = offsets(k, x.lat, x.lon, x.t0)
            a = k[(np.hypot(e, o) > 10) & (np.hypot(e, o) <= 25) & (w >= -5) & (w <= 30)]
            p = J.path(truth.near(x.day)[0])
            n += 1
            other += any(J.right(tuple(a[:, c] for c in range(5)), i, p) for i in range(len(a)))
        print(f"   of the {n} tornadoes, {other} have such a mark that is right about another tornado")
