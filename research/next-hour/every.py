"""What came at any 2-minute scan of the hour, at the points of the arrival test: every.py <set> <results folder> <folder> [hours]

score.py looks at six moments of the hour, 10 minutes apart. A storm that passes
between two of them counted as "didn't come". This reads all 30 scans from +2 to
+60 minutes for the starts that score.py has done and keeps the points only: one
file per start, (30, 146, 292), half a dBZ per step, 255 unknown or a missing scan.
"""
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")
import cv2, numpy as np
import mrms
from days import SETS
from fetch import BASE, nearest, shrink
from score import points

def one(job):
    key, i = job
    try: return i, points(shrink(*mrms.packed(mrms.get(mrms.S3 + key))))
    except Exception as e: return i, repr(e)

if __name__ == "__main__":
    which, results, out = sys.argv[1:4]
    hours = [int(h) for h in sys.argv[4].split(",")] if len(sys.argv) > 4 else range(23)
    os.makedirs(out, exist_ok=True); cv2.setNumThreads(1)
    starts = [(d, h) for d in SETS[which] for h in hours if os.path.exists(f"{results}/{d}_{h:02}_truth.npz") and not os.path.exists(f"{out}/{d}_{h:02}.npz")]
    print(len(starts), "starts", flush=True); have, last = {}, None
    with ThreadPoolExecutor(4) as pool:  # Amazon gets four at a time, no more
        for n, (day, hour) in enumerate(starts):
            if day != last: have, last = mrms.listing(day, BASE), day
            field = np.full((30, 146, 292), 255, np.uint8)
            jobs = [(nearest(have, hour * 3600 + 1800 + 120 * (i + 1), 60), i) for i in range(30)]
            for i, q in pool.map(one, [j for j in jobs if j[0]]):
                if isinstance(q, str): print(day, hour, i, q, flush=True)
                else: field[i] = q
            np.savez_compressed(f"{out}/{day}_{hour:02}.part.npz", field=field); os.replace(f"{out}/{day}_{hour:02}.part.npz", f"{out}/{day}_{hour:02}.npz")
            if n % 20 == 0: print(n, flush=True)
    print("done")
