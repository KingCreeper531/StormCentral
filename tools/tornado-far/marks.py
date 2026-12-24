"""
What counts in the end: right marks and early ones (before a warning or without one) at the same number of marks a day, against path 1's
second chance. Learned in path 1's folds, 3 days clear.

  python marks.py <work> <days learned from> <days counted> <joined.parquet,…> [<network.parquet,…>]
"""
import sys

import numpy as np

import base as B
import gate as G
import together as M


def table(d, days, scores, ref):
    """scores: name → a number per row. Prints right / early at each number of marks a day, and the differences to `ref`."""
    n, W = len(days), B.J.draws(days)
    tor = np.zeros(n)
    for q in B.tornadoes(sys.argv[1], days):
        tor[days.index(q["day"])] += 1
    big = int(tor.argmax())
    sub = {k: B.Marks(d, days, v) for k, v in scores.items()}
    right, early = d.right.to_numpy(float), d.before_warning.to_numpy(float)
    far = (d.km_radar > 100).to_numpy()
    got = {}
    for name, m in sub.items():
        print(f"\n{name}")
        for r in B.RATES:
            k = m.rate(r)
            a, e, f, c = (B.per_day(k, v, n) for v in (right, early, right * far, np.ones(len(d))))
            got[name, r] = a, e, f
            text = f"  {r:3.1f} a day ({int(c.sum())} marks): {a.sum():.0f} right, {e.sum():.0f} early ({100 * e.sum() / max(a.sum(), 1):.0f} of 100), {f.sum():.0f} right of {far[k[0]].sum()} far"
            if name != ref:
                a0, e0, f0 = got[ref, r]
                text += f" | right {B.difference(a, a0, W)}, without {days[big]} {B.difference(a, a0, W, big)}; early {B.difference(e, e0, W)}, without {B.difference(e, e0, W, big)}; far {B.difference(f, f0, W)}"
            print(text)
    return got


if __name__ == "__main__":
    work, learned, counted, joined, *net = sys.argv[1:]
    d, days, x = M.table(work, learned, joined, *net)
    s = {"path 1": d.second.to_numpy(float), "1: + nearest radar's low scans": M.chance(d, x, M.ONE), "4: + all radars": M.chance(d, x, M.ONE + M.ALL)}
    if net:
        s |= {"5: 1 + network on the second radar": M.chance(d, x, M.ONE + M.NET), "4 and 5": M.chance(d, x, M.ONE + M.ALL + M.NET)}
    days = sorted(B.words(counted))
    k = d.day.isin(set(days)).to_numpy()
    d, s = d[k].reset_index(drop=True), {n: v[k] for n, v in s.items()}
    print(len(days), "days", len(B.tornadoes(work, days)), "tornadoes")
    table(d, days, s, "path 1")
