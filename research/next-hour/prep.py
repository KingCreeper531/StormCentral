"""Cut training pieces: prep.py <set> <data folder> <out folder> <hours a day> <pieces per start>

Pieces of 320 x 320 cells, more of them where it rains. Each remembers how
much likelier it was to be picked, so that the loss can undo it and the
chances stay honest. `x.npy`: the scans 30, 20, 10 and 0 minutes before and
10, 20, 30, 44 and 60 after; `flow.npy`: motion on 40 x 40 squares;
with extra.py's files `extra.npy` and `have.npy`; `meta.npy`: weight, row, column, minute of the day, day of the year, day.
"""
import glob, os, sys
from concurrent.futures import ProcessPoolExecutor
for v in ("ONE_CORE", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"): os.environ.setdefault(v, "1")
import cv2, numpy as np
from datetime import datetime
import methods as M
from days import SETS

SIZE, FLOW = 320, 40

def one(job):
    root, tmp, day, hour, count = job
    p = f"{tmp}/{day}_{hour:02}.npz"
    if os.path.exists(p): return
    s = M.Start(root, day, hour, app=False)
    if not s.ok: return
    truth = [s.truth(l) for l in M.SCORED]
    if any(t is None for t in truth): return
    rng = np.random.default_rng(int(day) * 100 + hour)
    now, later = s.past[0], np.where(truth[4] == 255, 0, truth[4])
    # How likely each place is kept: a tenth when dry, up to always.
    k = cv2.resize(((now >= 40) | (later >= 40)).astype(np.float32) + 6 * ((now >= 70) | (later >= 70)).astype(np.float32), (M.W // 10, M.H // 10), interpolation=cv2.INTER_AREA)
    k = cv2.blur(k, (32, 32), anchor=(0, 0), borderType=cv2.BORDER_CONSTANT)
    cover = cv2.blur(cv2.resize(s.covered.astype(np.float32), (M.W // 10, M.H // 10), interpolation=cv2.INTER_AREA), (32, 32), anchor=(0, 0), borderType=cv2.BORDER_CONSTANT)
    keep = np.clip(0.08 + 4 * k, 0, 1) * (cover > 0.5)
    keep[(M.H - SIZE) // 10 + 1:] = 0; keep[:, (M.W - SIZE) // 10 + 1:] = 0
    odds = keep.ravel() / keep.sum()
    # Weights carry the whole start's share too: a wet country fills more of the pieces it really has.
    at = rng.choice(len(odds), count, replace=False, p=odds)
    flow = s.coarse_flow()
    fields = np.stack([s.past[b] for b in (30, 20, 10)] + [np.where(s.covered, now, 255)] + truth)
    xs, fs, ms, es = [], [], [], []
    more = np.load(f"{root}/{day}/x_{hour:02}.npz") if os.path.exists(f"{root}/{day}/x_{hour:02}.npz") else None
    if more is None and glob.glob(f"{root}/{day}/x_*.npz"): return
    if more is not None: extra, have = more["x"], more["have"]
    for a in at:
        y, x = a // keep.shape[1] * 10 // 8 * 8, a % keep.shape[1] * 10 // 8 * 8
        xs.append(fields[:, y:y + SIZE, x:x + SIZE]); fs.append(flow[:, y // 8:y // 8 + FLOW, x // 8:x // 8 + FLOW])
        if more is not None: es.append(extra[:, y // 2:(y + SIZE) // 2, x // 2:(x + SIZE) // 2])
        ms.append((keep.sum() / keep.ravel()[a] / (cover > 0.5).sum(), y, x, hour * 60 + 30, datetime.strptime(day, "%Y%m%d").timetuple().tm_yday, int(day)))
    np.savez(p + ".tmp.npz", **({"extra": np.stack(es), "have": np.stack([have] * count)} if es else {}), x=np.stack(xs), flow=np.stack(fs), meta=np.array(ms, np.float64)); os.replace(p + ".tmp.npz", p)

if __name__ == "__main__":
    which, root, out, hours, count = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    os.makedirs(out, exist_ok=True)
    jobs = []
    for d in SETS[which]:
        if not os.path.exists(f"{root}/{d}/2350.png") and not glob.glob(f"{root}/{d}/x_*.npz"): continue  # not here yet
        jobs += [(root, out, d, int(h), count) for h in np.random.default_rng(int(d)).choice(23, hours, replace=False)]
    print(len(jobs), "starts", flush=True)
    with ProcessPoolExecutor(int(os.environ.get("PROCS", 4))) as p:
        for i, _ in enumerate(p.map(one, jobs)):
            if i % 100 == 0: print(i, flush=True)
