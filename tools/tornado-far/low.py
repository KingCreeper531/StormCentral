"""
The rotation of path 1's storms in every lowest scan of the radars around them: the nearest, the next two, and airport radars.

  python low.py <work> <days.txt> <out folder> [processes]        one <day>.parquet each; days that are there are skipped

A row: storm, the first row of the table that could know the scan (`row`), radar, kind (w: weather radar, a: airport radar), start and
upload of the file, km and azimuth to the storm's place moved back to the scan's start, and sweep.rotation's values. Files are thrown away after reading.
"""
import datetime as dt
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import base as B
import radar
import scan
import sweep
from count import AIR, UTC
from storms import RADARS

LOWEST, CALC_S, OLD_S = 0.01, 40, 12 * 60
W, A = sorted(RADARS), sorted(AIR)
PLACE = {("w", s): RADARS[s] for s in W} | {("a", s): AIR[s][:2] for s in A}


def files(kind, site, a, b):
    """start → (key, upload) of all lowest scans that begin between a and b."""
    out, d = {}, dt.datetime.fromtimestamp(a, UTC).date()
    while d <= dt.datetime.fromtimestamp(b, UTC).date():
        for c in ("N0G", "N0U") if kind == "w" else ("TV0",):
            got = radar.level3_files(site, c, d)
            out = {**{k: v for k, v in got.items() if a <= k <= b}, **out}
            if len(got) > 50:
                break
        d += dt.timedelta(1)
    return out


def wanted(d, near=3):
    """Per row the radars that matter: the nearest weather radars within 150 km (four, in case some aren't working), airport radars within 90."""
    la, lo = d.lat.to_numpy(float), d.lon.to_numpy(float)
    w = np.stack([scan.km(la, lo, *RADARS[s]) for s in W], 1)
    a = np.stack([scan.km(la, lo, *AIR[s][:2]) for s in A], 1)
    out = {}
    first = np.argsort(w, 1)[:, : near + 1]
    for j in range(first.shape[1]):
        k = np.flatnonzero(w[np.arange(len(d)), first[:, j]] <= 150)
        for i in k:
            out.setdefault(("w", W[first[i, j]]), []).append(i)
    for i, j in zip(*np.nonzero(a <= 90)):
        out.setdefault(("a", A[j]), []).append(i)
    return {k: np.unique(v) for k, v in out.items()}


def day(args):
    d, name, folder = args
    begin = time.time()
    t, storm = d.t.to_numpy(float), d.storm.to_numpy()
    want = wanted(d)
    with ThreadPoolExecutor(16) as ex:
        lists = dict(zip(want, ex.map(lambda k: files(*k, t.min() - OLD_S, t.max()), want)))
        jobs = []
        for k, rows in want.items():
            rows = rows[np.argsort(t[rows], kind="stable")]
            at = t[rows] - CALC_S
            for start, (key, up) in lists[k].items():
                i = np.searchsorted(at, max(up, start + 20))
                j = np.searchsorted(at, start + OLD_S, side="right")
                if i >= j:
                    continue
                r = rows[i:j]
                _, one = np.unique(storm[r], return_index=True)  # each storm's first row that could know it
                jobs.append((k, start, up, key, r[one]))

        def load(j):
            for n in range(3):
                try:
                    b = radar.get(f"{radar.L3}/{j[3]}")
                    return b and b.content
                except RuntimeError:
                    pass

        out, bad, size = [], 0, 0
        for c in range(0, len(jobs), 200):
            part = jobs[c : c + 200]
            for (k, start, up, _, rows), buf in zip(part, ex.map(load, part)):
                size += len(buf or b"")
                try:
                    s = sweep.read(buf)
                except Exception:
                    bad += 1
                    continue
                for i in rows:
                    back = (t[i] - CALC_S - start) / 1000
                    la = d.lat.iat[i] - d.north.iat[i] * back / 111.195
                    lo = d.lon.iat[i] - d.east.iat[i] * back / (111.195 * np.cos(np.radians(la)))
                    az, far = scan.bearing(*PLACE[k], la, lo)
                    if far <= (90 if k[0] == "a" else 160):
                        out.append((storm[i], d.index[i], k[1], k[0], start, up, far, az, *sweep.rotation(s, az, far)))
    o = pd.DataFrame(out, columns=["storm", "row", "site", "kind", "start", "up", "km", "az", *sweep.NAMES])
    o = o.astype({c: "float32" for c in ("km", "az", *sweep.NAMES)})
    o.to_parquet(f"{folder}/{name}.part", compression="zstd")
    os.rename(f"{folder}/{name}.part", f"{folder}/{name}.parquet")
    return name, len(jobs), bad, size / 1e9, len(o), time.time() - begin


if __name__ == "__main__":
    work, listed, folder, *n = sys.argv[1:]
    os.makedirs(folder, exist_ok=True)
    d, days = B.storms(work)
    d = d[d["first"] >= LOWEST]
    todo = [(d[d.day == x], x, folder) for x in B.words(listed) if x in days and not os.path.exists(f"{folder}/{x}.parquet")]
    todo = sorted((x for x in todo if len(x[0])), key=lambda x: -len(x[0]))
    with Pool(int(n[0]) if n else 4) as p:
        for i, r in enumerate(p.imap_unordered(day, todo)):
            print(i + 1, "/", len(todo), r[0], *(round(x, 1) for x in r[1:]), flush=True)
