"""What cv.py's ways found, at the same numbers of marks a day:  python table.py <table folder> <list of days> <out> <work> <way>…"""
import sys
from multiprocessing import Pool

import numpy as np

import judge
import objects as O
import train as T

GRID = np.unique(np.r_[np.geomspace(0.01, 0.9, 90)].round(4))


def smoothed(t, v, files):
    """The mean of the storm's last few files."""
    s, n = v.astype(float).copy(), np.ones(len(v))
    for k in range(1, files):
        i = np.arange(len(v)) - k
        ok = (i >= 0) & (t.track[np.maximum(i, 0)] == t.track) & (t.c["_t"] - t.c["_t"][np.maximum(i, 0)] <= 120 * k + 90)
        s[ok] += v[i[ok]]
        n[ok] += 1
    return s / n


def one(a):
    folder, d, near, ways, out = a
    t = T.Table(folder, d, ["_track", "_t", "_up", "_ptor"])
    r = {}
    for w in ways:
        way, _, k = w.partition("@")
        v = t.c["_ptor"] / 100 if way == "ProbTor" else np.load(f"{out}/{way}-{d}.npy")
        r[w] = judge.counted(t, near, smoothed(t, v, int(k)) if k else v, t.c["_up"] + (0 if way == "ProbTor" else O.CALC_S), GRID)
    return d, t.there, r


def results(folder, ds, out, work, ways):
    tor = O.tornadoes(work)
    by = {}
    for q in tor:
        by.setdefault(q["day"], []).append(q)
    with Pool(4) as p:
        got = p.map(one, [(folder, d, by.get(d, []), ways, out) for d in ds], chunksize=4)
    ok = [d for d, there, _ in got if there >= 0.9]
    return {w: judge.Result(ok, {d: r[w] for d, _, r in got}, tor, GRID) for w in ways}


def lines(R):
    """Right of 100 and found of 100 at 1, 2, 3, 5 and 8 marks a day; right of 100 at 20 found, with its range."""
    at = [R.row(R.at(marks=m)) for m in (1, 2, 3, 5, 8)]
    k = R.row(R.at(found=20))
    return "  ".join(f"{a['right']:5.1f}/{a['found']:4.1f}" for a in at) + f"  | {k['right']} {k['right_range']} at {k['marks_a_day']:.1f}, {k['minutes_ahead']} min, EF2+ {k['ef2']}"


if __name__ == "__main__":
    folder, listed, out, work, *ways = sys.argv[1:]
    rs = results(folder, T.days(folder, listed), out, work, ways)
    print(f"{'right/found at marks a day:':28s} 1           2           3           5           8     | right at 20 found")
    for w, R in rs.items():
        print(f"{w:22s}", lines(R), flush=True)
