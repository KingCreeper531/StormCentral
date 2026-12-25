"""Today's future radar as it is now, at the points of within.py: against.py <set> <every> <folder>

For the starts that every.py has. Keeps for each start whether the picture has
20 (35) dBZ or more at one of its six frames. SMALL=1: on views of a phone's size.
"""
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
import methods as M, mrms
from fetch import BASE, nearest, shrink
from score import points

class Start: gap = 16

if __name__ == "__main__":
    which, every, out = sys.argv[1:4]; os.makedirs(out, exist_ok=True); cv2.setNumThreads(1); M.build()
    todo = [f for f in sorted(os.path.basename(p)[:-4] for p in glob.glob(f"{every}/*.npz")) if not os.path.exists(f"{out}/{f}.npz")]
    lists = {}
    def one(name):
        day, hour = name.split("_"); lists.setdefault(day, None)
        if lists[day] is None: lists[day] = mrms.listing(day, BASE)
        s = Start(); s.past = {}
        for back in (16, 0):
            q = shrink(*mrms.packed(mrms.get(mrms.S3 + nearest(lists[day], int(hour) * 3600 + 1800 - back * 60)))); q[q == 255] = 0; s.past[back] = q
        f = M.app_fine(s); top = np.max([points(f[l]) for l in (10, 20, 30, 40, 50, 60)], 0)
        np.savez_compressed(f"{out}/{name}.part.npz", reach_20=(top >= 40) * np.uint16(1000), reach_35=(top >= 70) * np.uint16(1000)); os.replace(f"{out}/{name}.part.npz", f"{out}/{name}.npz")
    with ThreadPoolExecutor(3) as p:  # each gets one scan at a time
        for i, _ in enumerate(p.map(one, todo)):
            if i % 50 == 0: print(i, "of", len(todo), flush=True)
    print("done")
