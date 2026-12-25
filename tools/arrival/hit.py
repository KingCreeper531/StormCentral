"""When the strong rain was within 5 km of the towns on a warned storm's path: hit.py <folder>   Uses the pictures came.py loaded; writes hit.npz."""
import datetime as dt
import glob
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import came
import mrms


def one(a):
    t, lat, lon, files = a
    row, col = np.round((came.NORTH - lat) * 100).astype(int), np.round((lon - came.WEST) * 100).astype(int)
    disk, base = came.disks(lat, 5), t - t % 120
    out = np.full((46, len(lat)), -128, np.int8)
    for k in range(46):
        s = base + k * 120 + 30
        n = min(files, key=lambda x: abs(x - s))
        if abs(n - s) > 90:
            continue
        try:
            out[k] = came.short(came.strength(mrms.decode(open(files[n], "rb").read()), row, col, disk))
        except Exception:  # noqa: BLE001  cut short in the archive
            pass
    return out


if __name__ == "__main__":
    w = sys.argv[1]
    d, m = json.load(open(f"{w}/path.json")), json.load(open(f"{w}/motion.json"))
    by = {}
    for n, r in enumerate(d["rows"]):
        by.setdefault(m[r["w"]]["t"], []).append(n)
    files = {}
    for f in glob.glob(f"{w}/mrms/*.gz"):
        files[int(dt.datetime.strptime(os.path.basename(f).split("_")[-1][:15], "%Y%m%d-%H%M%S").replace(tzinfo=dt.timezone.utc).timestamp())] = f
    jobs = []
    for t, n in by.items():
        some = {k: f for k, f in files.items() if t - 400 < k < t + 5800}
        jobs.append((t, np.array([d["rows"][i]["lat"] for i in n]), np.array([d["rows"][i]["lon"] for i in n]), some))
    s5 = np.full((46, len(d["rows"])), -128, np.int8)
    with ProcessPoolExecutor(4) as p:
        for n, x in zip(by.values(), p.map(one, jobs)):
            s5[:, n] = x
    np.savez_compressed(f"{w}/hit.npz", s5=s5)
    print(len(jobs), "moments,", len(d["rows"]), "towns")
