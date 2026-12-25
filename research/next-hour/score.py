"""Score methods on the days of a set, by TEST.md.

    score.py <set> <data folder> <results folder> <method,method> [hours, as 0,3,6]

One file per day, hour and method, holding counts that only have to be added
up. report.py does that, and draws days again for the ranges.
"""
import importlib, os, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
os.environ.setdefault("ONE_CORE", "1")
for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"): os.environ.setdefault(v, "1")
import cv2, numpy as np
import methods as M
from days import SETS

BLOCK, SMALL, POINT = 250, 50, 12
SQUARES = (1, 5, 21)
BINS = 1000  # a chance is kept as 1000 times its square root, a whole number, so that small ones keep their digits

def total(a, n):
    """Sums over n x n squares."""
    h, w = a.shape
    r = cv2.resize(a if a.dtype == np.float32 else a.view(np.uint8).astype(np.float32), (w // n, h // n), interpolation=cv2.INTER_AREA) * (n * n)
    return r if a.dtype.kind == "f" else np.round(r).astype(np.int64)

def near(mask, cells):
    """Within `cells` of a marked cell."""
    if not mask.any(): return np.zeros(mask.shape, bool)
    return cv2.distanceTransform((~mask).astype(np.uint8), cv2.DIST_L2, 5) <= cells

def yes(field, threshold): return field >= 2 * threshold

def blur(mask, n):
    """The share of marked cells in the square around each."""
    return cv2.blur(mask.view(np.uint8).astype(np.float32), (n, n), borderType=cv2.BORDER_CONSTANT)

class Truth:
    """What happened, and the parts of the scores that every method shares."""
    def __init__(self, s):
        self.now = s.past[0]
        self.fields = {l: s.truth(l) for l in M.LEADS}
        self.lead = {}
        self.calm = ~near(yes(self.now, 35), 20)
        for l in M.SCORED:
            q = self.fields[l]
            if q is None: continue
            mask = s.covered & (q != 255)
            q = np.where(mask, q, 0)
            obs = [yes(q, t) for t in M.THRESHOLDS]
            m = mask.view(np.uint8).astype(np.float32)
            blurs = [[blur(o, n) for n in SQUARES[1:]] for o in obs]
            self.lead[l] = (mask, obs, blurs, m, [total(o, BLOCK) for o in obs], [[total(cv2.multiply(cv2.multiply(b, b), m), BLOCK) for b in bs] for bs in blurs])

def points(q): return q[POINT // 2::POINT, POINT // 2::POINT]

def groups(s):
    """Counts per 250 x 250 block at the start that sort it into kinds."""
    q = s.past[0]
    out = {"cover": total(s.covered, BLOCK), "rain": total(yes(q, 20), BLOCK)}
    rot = cv2.imread(f"{s.root}/{s.day}/rot_{s.hour:02}30.png", cv2.IMREAD_UNCHANGED)
    out["rot"] = total((rot > 0) & near(yes(q, 45), 5), BLOCK) if rot is not None else np.full((7, 14), -1)
    line, cells, longest = (np.zeros((7, 14), np.int64) for _ in range(3))
    strong = yes(q, 40).astype(np.uint8)
    closed = cv2.morphologyEx(strong, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    n, lab, stat, mid = cv2.connectedComponentsWithStats(closed, connectivity=8)
    for i in range(1, n):
        x, y, w, h, area = stat[i]
        if area < 4: continue
        by, bx = min(6, int(mid[i][1]) // BLOCK), min(13, int(mid[i][0]) // BLOCK)
        long = 2.0
        if max(w, h) > 25:
            yy, xx = np.nonzero(lab[y:y + h, x:x + w] == i)
            (_, _), (a, b), _ = cv2.minAreaRect(np.stack([xx * 0.82, yy], 1).astype(np.float32))
            long = max(a, b) * 2.2  # km: a cell is 2.2 km high
            if long >= 150 and long >= 3 * max(min(a, b) * 2.2, 2.2):
                line[np.unique(np.minimum(6, (yy + y) // BLOCK)).min():np.minimum(6, (yy + y) // BLOCK).max() + 1, ((xx + x) // BLOCK).min():((xx + x) // BLOCK).max() + 1] = 1
        cells[by, bx] += 1
        longest[by, bx] = max(longest[by, bx], int(long))
    return {**out, "line": line, "cells": cells, "longest": longest}

def score_yes(f, truth, lead, k):
    """Everything about one yes-or-no forecast."""
    mask, obs, obs_blur, m, obs_total, obs_square = truth.lead[lead]
    f = f & mask; o = obs[k]
    hits, made, seen = total(f & o, BLOCK), total(f, BLOCK), obs_total[k]
    fss = [[made + seen - 2 * hits, made + seen]]  # squares of one cell
    for j, n in enumerate(SQUARES[1:]):
        a, b = blur(f, n), obs_blur[k][j]
        d = cv2.subtract(a, b)
        fss.append([total(cv2.multiply(cv2.multiply(d, d, dst=d), m, dst=d), BLOCK), total(cv2.multiply(cv2.multiply(a, a, dst=a), m, dst=a), BLOCK) + obs_square[k][j]])
    out = {"hits": np.stack([hits, made, seen]).astype(np.int32), "fss": np.array(fss, np.float32)}
    if M.THRESHOLDS[k] == 35:
        c = truth.calm
        out["new"] = np.stack([total(f & o & c, BLOCK), total(f & c, BLOCK), total(o & c, BLOCK)]).astype(np.int32)
        out["change"] = np.stack([total(f & o, SMALL), total(f, SMALL), total(o, SMALL), total(yes(truth.now, 35) & mask, SMALL)]).astype(np.int16)
    return out

def score_chance(p, truth, lead, k):
    mask, obs = truth.lead[lead][:2]
    o = obs[k][mask]; p = p[mask]
    return np.stack([np.bincount(p, minlength=BINS + 1), np.bincount(p[o], minlength=BINS + 1)]).astype(np.int32)

def one(job):
    """`methods` may be plain (lead: strength) or chances (lead: [per threshold, 0 to 1000]), told apart by the keys they carry."""
    root, out, day, hour, names, module, cuts = job
    try:
        todo = [n for n in names if not os.path.exists(f"{out}/{day}_{hour:02}_{n}.npz")]
        if not todo: return
        s = M.Start(root, day, hour)
        if not s.ok: return f"{day} {hour}: a scan is missing"
        truth = Truth(s)
        table = importlib.import_module(module)
        g = f"{out}/{day}_{hour:02}_truth.npz"
        if not os.path.exists(g):
            arrive = np.stack([points(truth.fields[l]) if truth.fields[l] is not None else np.full((146, 292), 255, np.uint8) for l in (10, 20, 30, 40, 50, 60)])
            np.savez_compressed(g, **groups(s), start=np.where(points(s.covered), points(s.past[0]), 255), arrive=arrive)
        for name in todo:
            f = getattr(table, "METHODS", M.SIMPLE)[name](s)
            res = {}
            chance = f.get("chance", False)
            for l in M.SCORED:
                if l not in truth.lead: continue
                for k, t in enumerate(M.THRESHOLDS):
                    if chance:
                        res[f"chance_{l}_{t}"] = score_chance(f[l][k], truth, l, k)
                        if cuts is None: continue
                    b = f[l][k] >= cuts[name][f"{l}_{t}"] if chance else yes(f[l], t)
                    for key, v in score_yes(b, truth, l, k).items(): res[f"{key}_{l}_{t}"] = v
            for t in (20, 35):
                if chance:  # the highest chance of any lead at the point: chance.py turns it into "within the hour"
                    res[f"reach_{t}"] = np.max([points(f[l][M.THRESHOLDS.index(t)]) for l in (10, 20, 30, 40, 50, 60)], 0)
                if chance and cuts is None: continue
                k = M.THRESHOLDS.index(t)
                res[f"arrive_{t}"] = np.stack([points(f[l][k] >= cuts[name][f"{l}_{t}"] if chance else yes(f[l], t)) for l in (10, 20, 30, 40, 50, 60)])
            tmp = f"{out}/{day}_{hour:02}_{name}.tmp.npz"
            np.savez_compressed(tmp, **res); os.replace(tmp, tmp.replace(".tmp", ""))
    except Exception as e:
        import traceback
        return f"{day} {hour}: {traceback.format_exc()}"

if __name__ == "__main__":
    which, root, out, names = sys.argv[1:5]
    hours = [int(h) for h in sys.argv[5].split(",")] if len(sys.argv) > 5 and sys.argv[5] != "all" else range(23)
    os.makedirs(out, exist_ok=True)
    import json
    cuts = json.load(open(os.environ["CUTS"])) if os.environ.get("CUTS") else None
    if "app" in names: M.build()
    jobs = [(root, out, d, h, names.split(","), os.environ.get("METHODS", "methods"), cuts) for d in SETS[which][::int(os.environ.get("EVERY", 1))] for h in hours]
    with ProcessPoolExecutor(int(os.environ.get("PROCS", 4))) as p:
        for i, r in enumerate(p.map(one, jobs)):
            if r: print(r, flush=True)
            if i % 50 == 0: print(i, "of", len(jobs), flush=True)
    print("done")
