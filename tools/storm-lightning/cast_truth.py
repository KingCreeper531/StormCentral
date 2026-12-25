"""
What came true at every place, for the three questions of LIGHTNINGCAST.md:  PEOPLE=<census file> python cast_truth.py <out folder> <days.txt> [processes]

One .npy per time, rows: flash within 10 km in the 30 minutes before now, in the 60 after; km to the nearest flash of the 30 before (99 at
most); stroke to the ground in the 30 before, the 30 after, the 60 after. Without all files of strokes, or with 1 of 20 satellite files
missing, no truth for that time.
"""
import datetime as dt
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context

import numpy as np

import grids_at as G
import look as K

TIMES = range(3, 9)


def urls(a, b):
    out, h = [], a // 3600 * 3600
    while h < b:
        base = f"https://noaa-goes{19 if h >= K.EAST19 - 3599 else 16}.s3.amazonaws.com/"
        for k in re.findall("<Key>([^<]*)", G.get(base, params={"list-type": 2, "prefix": f"GLM-L2-LCFA/{dt.datetime.fromtimestamp(h, G.UTC):%Y/%j/%H}/"}).text):
            t = dt.datetime.strptime(re.search(r"_s(\d{13})", k)[1], "%Y%j%H%M%S").replace(tzinfo=G.UTC).timestamp()
            out += [(t, base + k)] if a <= t < b else []
        h += 3600
    return sorted(set(out))


def one(a):
    out, day = a
    P, said = G.Places(), []
    with ThreadPoolExecutor(8) as net:
        s = G.Strokes(day, 30)
        for k in TIMES:
            o, now = f"{out}/{day}_{k}.npy", G.R.O.begins(day) + 7200 * k + 300
            if os.path.exists(o):
                continue
            g = [s.upto(now + 1800 * i) for i in range(3)]
            u = urls(now - 1800, now + 3600)
            f = list(net.map(lambda x: K.flashes(x[1]), u))
            n = [sum(x is not None for (t, _), x in zip(u, f) if (t < now) == w) for w in (True, False)]
            if any(x is None for x in g) or n[0] < 0.95 * 90 or n[1] < 0.95 * 180:
                said.append(f"{k}: no truth {[x is not None for x in g]} {n}")
                continue
            b, c = (np.concatenate([np.zeros((2, 0))] + [x for (t, _), x in zip(u, f) if x is not None and (t < now) == w], 1) for w in (True, False))
            km = np.minimum(G.cKDTree(G.flat(*b)).query(P.xyz)[0], 99) if b.shape[1] else np.full(len(P.lat), 99.0)
            st = [P.near(*x) for x in g]
            np.save(o + ".part.npy", np.stack([km <= 10, P.near(*c), km, st[0], st[1], st[1] | st[2]]).astype(np.float32))
            os.rename(o + ".part.npy", o)
    return day, said


if __name__ == "__main__":
    days = open(sys.argv[2]).read().split()
    G.R.allowed(days)
    os.makedirs(sys.argv[1], exist_ok=True)
    with get_context("spawn").Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 2) as p:
        for r in p.imap_unordered(one, [(sys.argv[1], d) for d in days]):
            print(*r, flush=True)
