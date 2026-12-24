"""
Do path 1's places lie ahead of path 2's? No tornado is used.  python distance.py <path 1's table> <path 2's table> <days>

For path 1's rows from a chance of 0.02, moved back by s seconds of their own motion: how far the nearest place of path 2 from 0.05 is.
"""
import sys

import numpy as np

import place
import rows

if __name__ == "__main__":
    a, b, listed = sys.argv[1:]
    days = rows.allowed(open(listed).read().split())
    q, b = rows.load(a, days), rows.load(b, days)
    q, b = q[q.score >= 0.02], b[b.score >= 0.05]
    for s in range(-120, 601, 120):
        m = place.moved(q, s, 1.0)
        v = np.concatenate([rows.beside(m[m.day == d], b[b.day == d], ["score"], None, 20)[:, 1] for d in days])
        print(f"{s:4d} s back: {len(v)} rows, {np.isfinite(v).sum()} with a place within 20 km, middle {np.nanmedian(v):.2f} km, within 5 km {100 * (np.nan_to_num(v, nan=99) <= 5).mean():.1f} of 100")
