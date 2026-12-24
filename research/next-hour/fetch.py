"""Download days of MRMS, shrink them to 0.02 degrees, keep only that: fetch.py <set> <folder>.

One PNG per scan: 0 is 0 dBZ or no echo, then half a dBZ per step, 255 is no radar coverage.
`rot_HH30.png` is 1 where the 30-minute mid-level rotation track reaches 0.010/s (the file counts in thousandths).
"""
import os, sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import cv2, numpy as np
import mrms
from days import MINUTES, SETS

BASE, ROT = "MergedBaseReflectivityQC_00.50", "RotationTrackML30min_00.50"

def shrink(img, a, b):
    zero = round(-a / b)  # the whole number that means 0 dBZ
    fine = cv2.subtract(img, np.full_like(img, zero))  # stops at 0
    q = np.minimum(np.round(cv2.resize(fine * 16, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA) * np.float32(b * 2 / 16)), 250).astype(np.uint8)
    none = img <= (-900 - a) / b
    q[none[::2, ::2] | none[1::2, 1::2]] = 255
    return q

def nearest(have, sec, most=90):
    # Stamps run 0 to 59 s after the even minute, now and then a scan is missing.
    k = min(have, key=lambda s: abs(s - sec - 30), default=None)
    return have[k] if k is not None and abs(k - sec - 30) <= most else None

def one(job):
    key, path, rot = job
    try: img, a, b = mrms.packed(mrms.get(mrms.S3 + key))
    except Exception as e: return f"{key}: {e!r}"
    if rot: q = cv2.dilate((img >= (10 - a) / b - 1e-3).astype(np.uint8), np.ones((4, 4), np.uint8), anchor=(0, 0))[::4, ::4]
    else: q = shrink(img, a, b)
    cv2.imwrite(path + ".part.png", q); os.replace(path + ".part.png", path)

def jobs(day, root):
    os.makedirs(f"{root}/{day}", exist_ok=True)
    have, out = mrms.listing(day, BASE), []
    rot = {} if day < "2025" else mrms.listing(day, ROT)  # only for the groups of the test
    for h in range(24):
        for m in MINUTES: out.append((nearest(have, h * 3600 + m * 60), f"{root}/{day}/{h:02}{m:02}.png", False))
        if rot: out.append((nearest(rot, h * 3600 + 1800), f"{root}/{day}/rot_{h:02}30.png", True))
    return [j for j in out if j[0] and not os.path.exists(j[1])]

if __name__ == "__main__":
    cv2.setNumThreads(1)
    root = sys.argv[2]
    with ThreadPoolExecutor(16) as t: todo = [j for js in t.map(lambda d: jobs(d, root), SETS[sys.argv[1]]) for j in js]
    order = {d: k for k, d in enumerate(np.random.default_rng(0).permutation(SETS[sys.argv[1]]).tolist())}
    todo.sort(key=lambda j: order[os.path.basename(os.path.dirname(j[1]))])  # days in a mixed order, so that the first ones already cover all seasons
    print(len(todo), "scans", flush=True)
    with ProcessPoolExecutor(int(os.environ.get("PROCS", 6))) as p:
        for i, err in enumerate(p.map(one, todo, chunksize=4)):
            if err: print(err, flush=True)
            if i % 1000 == 0: print(i, flush=True)
    print("done")
