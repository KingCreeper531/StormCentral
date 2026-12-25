"""
Reads a list of volumes and writes every object with its predictors. It knows nothing about tornadoes: a list of files goes in, numbers come out.

  python run.py <jobs.jsonl> <out folder> [processes] [part/parts] [--every]

Jobs: {"key", "points": [[id, lat, lon, t, off]…]}; the points are places to measure as well (only for learning the published form).
--cuts: also the gates around every object (<n>.cut, <n>.at), so that nothing has to be fetched again for other predictors.
--every: all lowest scans of a volume, not only the first.
<out>/<n>.parquet  pieces of 100 volumes, one row per object: key, scan (0, 1…), t0, t1, lat, lon, kind (0 automatic, else a report's id), away, gates (reports: minus the bits for the strongest shear anywhere, 1, and inside the rain mask, 2), shear, first, nrays, sizes (bits: under which sizes of the rain mask it is found) and the predictors
<out>/<n>.csv      one row per volume: key, scans, objects, MB, seconds, what went wrong
A piece that is there isn't made again.
"""
import csv
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import numpy as np
import pandas as pd

import level2
import recipe as T

SIZE = 100
CUTS = "--cuts" in sys.argv


def place(lat, lon, x, y):
    """Metres east and north of the radar to degrees, on the sphere."""
    d, b, a = np.hypot(x, y) / 6371008.8, np.arctan2(x, y), np.radians(lat)
    la = np.arcsin(np.sin(a) * np.cos(d) + np.cos(a) * np.sin(d) * np.cos(b))
    return float(np.degrees(la)), float(lon + np.degrees(np.arctan2(np.sin(b) * np.sin(d) * np.cos(a), np.cos(d) - np.sin(a) * np.sin(la))))


def metres(lat, lon, la, lo):
    a, b, dl = np.radians(lat), np.radians(la), np.radians(lo - lon)
    y, x = np.sin(dl) * np.cos(b), np.cos(a) * np.sin(b) - np.sin(a) * np.cos(b) * np.cos(dl)
    c = np.arccos(np.clip(np.sin(a) * np.sin(b) + np.cos(a) * np.cos(b) * np.cos(dl), -1, 1)) * 6371008.8
    n = np.hypot(x, y) or 1
    return c * y / n, c * x / n


def look(job, scans, cuts=None):
    rows, X = [], []
    for n, s in enumerate(scans):
        if "lat" not in s:
            continue
        w = T.prepare(s)
        t = (s["t0"] + s["t1"]) / 2
        # The objects under each size of the rain mask, every place once; `sizes` holds a bit for each size it is found with.
        found, bits = [], {}
        for b, size in enumerate(T.SIZES):
            for o in T.objects(w, size=size):
                if o[:2] not in bits:
                    found.append((0, 0.0, *o))
                bits[o[:2]] = bits.get(o[:2], 0) | 1 << b
        # A report's nearest minute within 90 seconds, and the strongest shear within 10 km of it, 25 m more a minute from its ends.
        inside = {**w, "shear": np.where(w["mask"], w["shear"], np.nan)}
        best = {}
        for i, la, lo, tp, off in job.get("points", ()):
            if abs(tp - t) <= 90 and (i not in best or abs(tp - t) < abs(best[i][2] - t)):
                best[i] = (la, lo, tp, off)
        for i, (la, lo, _, off) in best.items():
            x, y = metres(s["lat"], s["lon"], la, lo)
            # The strongest shear anywhere (bit 1) and the strongest inside the rain mask (bit 2), often the same.
            peaks = {}
            for bit, q in ((1, w), (2, inside)):
                if p := T.nearest_peak(q, x, y, 10_000 + 25 * off):
                    peaks[p] = peaks.get(p, 0) | bit
            for p, bit in peaks.items():
                px, py = T.xy(w, p[0], p[1])
                found.append((i, float(np.hypot(px - x, py - y)), *p, -bit))
        done = {}
        for i, away, a, g, z, size in found:
            if (a, g) not in done:
                done[a, g] = T.predictors(w, a, g)
                if cuts is not None:
                    shape, b = T.cut(w, s, a, g)
                    cuts[1].write(json.dumps([job["key"], n, a, g, shape, cuts[0].tell(), len(b)]) + "\n")
                    cuts[0].write(b)
            la, lo = place(s["lat"], s["lon"], *T.xy(w, a, g))
            rows.append((job["key"], n, s["t0"], s["t1"], la, lo, i, away, size, z, s["start"], s["nrays"], bits.get((a, g), 0)))
            X.append(done[a, g])
    return rows, X


def piece(a):
    n, jobs, out, every = a
    name = f"{out}/{n:05d}"
    if os.path.exists(name + ".csv"):
        return 0
    rows, X, log = [], [], []
    cuts = (open(name + ".cut", "wb"), open(name + ".at", "w")) if CUTS else None
    # Volumes are fetched ahead by a few threads, unpacked and looked at here.
    with ThreadPoolExecutor(3) as ex:
        waiting, it = [], iter(jobs)

        def more():
            while len(waiting) < 4 and (j := next(it, None)):
                waiting.append((j, ex.submit(level2.lowest, j["key"], every)))

        more()
        while waiting:
            j, f = waiting.pop(0)
            t, why, scans, size, k = time.time(), "", [], 0, 0
            try:
                scans, size = f.result()
                r, x = look(j, scans, cuts)
                rows += r
                X += x
                k = len(r)
            except Exception as e:  # one broken file mustn't stop the rest
                why = f"{type(e).__name__}: {e}"[:100]
            more()
            log.append((j["key"], len(scans), k, round(size / 1e6, 2), round(time.time() - t, 2), why, int(bool(scans) and bool(np.isfinite(scans[0]["RHO"]).any()))))
    if cuts:
        [f.close() for f in cuts]
    if rows:
        d = pd.DataFrame(rows, columns="key scan t0 t1 lat lon kind away gates shear first nrays sizes".split())
        d = pd.concat([d, pd.DataFrame(np.stack(X), columns=T.NAMES)], axis=1)
        d.to_parquet(name + ".parquet", compression="zstd")
    with open(name + ".tmp", "w", newline="") as f:
        csv.writer(f).writerows([("key", "scans", "objects", "mb", "seconds", "why", "dual"), *log])
    os.replace(name + ".tmp", name + ".csv")
    return len(jobs)


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    os.makedirs(a[1], exist_ok=True)
    jobs = [json.loads(l) for l in open(a[0])]
    work = [(n, jobs[i : i + SIZE], a[1], "--every" in sys.argv) for n, i in enumerate(range(0, len(jobs), SIZE))]
    if len(a) > 3:
        k, m = map(int, a[3].split("/"))
        work = work[k::m]
    t, done = time.time(), 0
    with Pool(int(a[2]) if len(a) > 2 else 4) as p:
        for n in p.imap_unordered(piece, work):
            done += n
            print(f"{done} volumes, {time.time() - t:.0f} s", flush=True)
