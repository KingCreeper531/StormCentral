"""The forecast maps of some starts of 2026 as the app gets them: drawn.py <folder>. drawn.ts counts with them what lies inside the lines."""
import json, os, sys, time, calendar
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
import country as C, mrms
from days import PROVE
from fetch import BASE, nearest

if __name__ == "__main__":
    out = sys.argv[1]; part, parts = int(sys.argv[2]), int(sys.argv[3]); os.makedirs(out, exist_ok=True); cv2.setNumThreads(1); here = os.path.dirname(os.path.abspath(__file__))
    net = C.load(f"{here}/weights/net_a.onnx"); table = {int(t): np.floor(np.array(v) / 100 + 0.5).astype(np.uint8) for t, v in json.load(open(f"{here}/within.json"))["net_a"].items()}
    for i, day in list(enumerate(PROVE))[part::parts]:
        have = mrms.listing(day, BASE)
        for hour in ((1, 10, 19), (4, 13, 22))[i % 2]:
            if os.path.exists(f"{out}/{day}_{hour:02}.bin"): continue
            keys = [nearest(have, hour * 3600 + 1800 - b * 60) for b in (30, 20, 10, 0)]
            if not all(keys): continue
            scans = [C.shrink(*mrms.packed(mrms.get(mrms.S3 + k))) for k in keys]; known = scans[3] != 255
            for q in scans: q[q == 255] = 0
            best = {t: np.zeros((C.H, C.W), np.uint16) for t in C.KEPT}
            for _, t, p in C.chances(net, scans, time.gmtime(calendar.timegm(time.strptime(day, "%Y%m%d")) + hour * 3600 + 1800)): np.maximum(best[t], p, out=best[t])
            cells = C.tenths(best[20], table[20], scans[3], 20, known) | C.tenths(best[35], table[35], scans[3], 35, known) << 4
            cells.tofile(f"{out}/part{part}"); os.replace(f"{out}/part{part}", f"{out}/{day}_{hour:02}.bin")
        print(day, flush=True)
