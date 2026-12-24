"""
Do path 1's places lie ahead of path 2's? No tornado is used.  python distance.py <path 1's table> <path 2's table> <days>

For path 1's rows from a chance of 0.02, moved back by s seconds of their own motion: how far the nearest place of path 2 from 0.05 is.
"""
import sys

import numpy as np

import back
import rows

if __name__ == "__main__":
    a, b, listed = sys.argv[1:]
    days = rows.allowed(open(listed).read().split())
    q, b = rows.load(a, days, at_tornado=False), rows.load(b, days)
    q, b = q[q.score >= 0.02], b[b.score >= 0.05]
    ways = {f"{s} s back": back.moved(q, s, 1.0) for s in range(-120, 601, 120)}
    ways |= {f"{x} km behind, {y} to the right": rows.J.at_tornado(q, x, y) for x, y in ((5.0, 0.0), (5.0, 3.7), (5.0, -3.7), (3.0, 3.7), (7.0, 3.7), (5.0, 6.0))}
    for name, m in ways.items():
        v = np.concatenate([rows.beside(m[m.day == d], b[b.day == d], ["score"], None, 20)[:, 1] for d in days])
        print(f"{name}: {len(v)} rows, {np.isfinite(v).sum()} with a place within 20 km, middle {np.nanmedian(v):.2f} km, within 5 km {100 * (np.nan_to_num(v, nan=99) <= 5).mean():.1f} of 100")
