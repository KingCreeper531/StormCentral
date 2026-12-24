"""
One way against ProbTor at the same number of marks a day: right marks, ranges by blocks of five days, without the biggest
day, and how many right marks came before a warning or without one.

  python compare_same.py <table folder> <list of days> <scores> <work> <way[@files]> [marks a day…]
"""
import os
import sys
from multiprocessing import Pool

import numpy as np

import judge
import objects as O
import table as B
import train as T

S = judge.S


def warnings_of(work, ds):
    from truth import warnings

    war = {w["id"]: w for w in warnings(sorted(f"{work}/warn/{y}.zip" for y in {d[:4] for d in ds}))}
    return sorted(war.values(), key=lambda w: w["t0"])


def one(a):
    """Every mark of a day: right about which tornadoes, warned or not."""
    folder, d, near, war, way, th, out = a
    import shapely

    t = T.Table(folder, d, ["_track", "_t", "_up", "_ptor", "_lat", "_lon"])
    by = {q["id"]: q for q in near}
    way, _, k = way.partition("@")
    r = []
    for name, level in ((way, th[0]), ("ProbTor", th[1])):
        v = t.c["_ptor"] / 100 if name == "ProbTor" else np.load(f"{out}/{name}-{d}.npy")
        v = B.smoothed(t, v, int(k)) if k and name != "ProbTor" else v
        when = t.c["_up"] + (0 if name == "ProbTor" else O.CALC_S)
        right, ms = judge.ids(t.hits), []
        place = {(int(a), float(b)): i for i, (a, b) in enumerate(zip(t.track, when))}
        for s, m in judge.marks(t, v, when, level):
            if not t.b <= m < t.b + 86400:
                continue
            q, i = right(s, m), place[(s, m)]
            pts = [(t.c["_lon"][i], t.c["_lat"][i])] + [(by[x]["lon"], by[x]["lat"]) for x in q if x in by]
            on = bool(q) and any(w["t0"] <= m < w["t1"] and any(shapely.contains_xy(w["area"], x, y) for x, y in pts) for w in war)
            ms.append((m, q, bool(q) and not on))
        r.append(ms)
    return d, r


def blocks(ds, size=5):
    import datetime as dt

    b = np.array([dt.date.fromisoformat(d).toordinal() // size for d in ds])
    return np.unique(b, return_inverse=True)[1]


def compare(folder, listed, out, work, way, a_day):
    """a_day: marks a day at which both are looked at."""
    ds = T.days(folder, listed)
    rs = B.results(folder, ds, out, work, [way, "ProbTor"])
    ds, tor = rs[way].days, O.tornadoes(work)
    by, war = {}, warnings_of(work, ds)
    for q in tor:
        by.setdefault(q["day"], []).append(q)
    rows = []
    # The grid's threshold nearest to that number of marks, for each of the two.
    pick = lambda R: float(R.grid[int(np.argmin(np.abs(R.n[0].mean(1) - a_day)))])
    th = pick(rs[way]), pick(rs["ProbTor"])
    todo = [(folder, d, by.get(d, []), [w for w in war if O.begins(d) - 7200 < w["t1"] and w["t0"] < O.begins(d) + 93600], way, th, out) for d in ds]
    with Pool(4) as p:
        got = dict(p.map(one, todo, chunksize=2))
    n = np.array([[[len(m), sum(bool(x[1]) for x in m), sum(x[2] for x in m)] for m in got[d]] for d in ds], float)  # days × 2 × 3
    b = blocks(ds)
    w = S.draws(b.max() + 1)[:, b]
    total = S.total([q for q in tor], ds)
    big = np.argmax(total)
    # Differences in right marks at equal marks: ProbTor's right marks scaled to our number (they differ by the grid's step).
    def right_more(m):
        return (m[..., 0, 1] - m[..., 1, 1] * m[..., 0, 0] / np.maximum(m[..., 1, 0], 1)) / len(ds)

    def line(k, w1):
        s = (n[:, k] * w1[:, None]).sum(0)
        boot = np.einsum("bd,dj->bj", w * w1, n[:, k])
        return f"{s[0] / w1.sum():5.2f} marks a day, right {100 * s[1] / s[0]:4.1f} {S.between(100 * boot[:, 1] / boot[:, 0])}, before or without a warning {100 * s[2] / max(s[1], 1):.0f}% of {s[1]:.0f}"

    for text, w1 in (("all days", np.ones(len(ds))), (f"without {ds[big]}", (np.arange(len(ds)) != big).astype(float))):
        m = np.einsum("d,dkj->kj", w1, n)
        boot = np.einsum("bd,dkj->bkj", w * w1, n)
        rows.append(f"  {text}\n    {way:12s} {line(0, w1)}\n    ProbTor      {line(1, w1)}\n    right marks more a day {right_more(m):.3f} {[round(float(x), 3) for x in np.percentile(right_more(boot), [5, 95])]}, that is {100 * right_more(m) * len(ds) / max(m[1, 1] * m[0, 0] / m[1, 0], 1):+.0f}%")
    return f"at about {a_day} marks a day\n" + "\n".join(rows)


if __name__ == "__main__":
    folder, listed, out, work, way, *a = sys.argv[1:]
    for x in a or ("1.5", "3", "5", "8"):
        print(compare(folder, listed, out, work, way, float(x)), flush=True)
