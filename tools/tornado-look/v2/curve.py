"""
How often marks are right when only the surest are made: ProbTor at listed storms and one way of ours, at 0.25 to 8 marks a day.

  python curve.py <work> <table folder> <scores> <list of days> <way> [<list for a check>]

With a second list, the levels found on the first are used unchanged on the second.
"""
import sys

import numpy as np

import report as R
import train as T

J = R.J
J.PROBTOR = np.r_[np.arange(2, 20, 2), np.arange(20, 60, 5), np.arange(60, 100)].astype(float)
A_DAY = (0.25, 0.5, 1, 1.5, 2, 3, 5, 8)


def line(r, s, k):
    on = np.ones(len(r.days)) * (r.there if s.startswith("probtor") else 1)
    x = r.row(s, k, on)
    a, b = x["right_marks_before_or_without_a_warning"]
    return f"| {x['marks_a_day']} ({x['marks']}) | {x['right']} | {x['right_range']} | {x['found']} | {x['ef2']} | {x['minutes_ahead']} | {a} of {b} |"


if __name__ == "__main__":
    work, folder, scores, first, way, *second = sys.argv[1:]
    levels = {}
    for listed in (first, *second):
        have = set(R.T.days(folder))
        ds = [d for d in sorted(T.allowed(open(listed).read().split())) if d in have]
        said = R.said(folder, scores, way, ds)
        grid = np.unique(np.r_[np.geomspace(0.02, 0.9, 60), list(levels.get("mine", []))])
        r = J.judge(work, ds, said, {"strong": 9.0} | {f"l{i}": float(g) for i, g in enumerate(grid)})
        print(f"\n{listed}: {len(ds)} days, {int(r.all.sum())} tornadoes\n| level | marks a day (all) | right of 100 | range | found of 100 | EF2+ | minutes ahead | right marks before or without a warning |\n|---|---|---|---|---|---|---|---|")
        for s, at in (("probtor_listed", J.PROBTOR), ("mine", r.grid)):
            if s not in levels:
                m = r.n[s][0].mean(1)
                levels[s] = [float(at[int(np.argmin(np.abs(m - g)))]) for g in A_DAY]
            for v in sorted(set(levels[s]), reverse=True):
                print(f"| {'ProbTor ' if s != 'mine' else 'model '}{v:.3g} {line(r, s, int(np.argmin(np.abs(at - v))))}")
        sys.stdout.flush()
