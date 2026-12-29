"""The newest picture as the Radar page reads it at each station: here (0 to 4), broad, over (0, 5, 10, 15); `python word.py open|closed` adds w/<moment>.json"""
import datetime as D, glob, gzip, json, math, os, sys
import numpy as np
from scipy.ndimage import label
from load import CELLS, M, get, grid, pool
import eccodes as ec
os.makedirs("w", exist_ok=True)
def whole(on):
    """Of these cells the ones in an echo of 12 or more, corners too."""
    n, _ = label(on, np.ones((3, 3))); c = np.bincount(n.ravel()); c[0] = 0; return (c >= 12)[n].ravel()
def words(v):
    g = v.reshape(3500, 7000); wet, faint = whole(g >= 20), whole(g >= 5); o = []
    for i, r in CELLS:
        a, b = i[r <= 2], i[r <= 3]; here = broad = over = 0
        if wet[a].any(): here = 1 + sum(int((v[b][wet[b]] >= s).sum() >= 4) for s in (35, 50, 65)); broad = int(wet[a].mean() >= .5)
        elif faint[a].any(): m = v[a][faint[a]].max(); over = 15 if m >= 15 else 10 if m >= 10 else 5
        o.append([here, broad, over])
    return o
shut = {o["day"]: o["closed"] for o in json.load(open("days.json"))}
F = [f for f in sorted(glob.glob("x/*.json")) if shut[f[2:12]] == (sys.argv[1] == "closed") and not os.path.exists("w" + f[1:])]
def raw(f): t = D.datetime.fromisoformat(json.load(open(f))["radar"][0]); return get(f"{M}CONUS/MergedBaseReflectivityQC_00.50/{t:%Y%m%d}/MRMS_MergedBaseReflectivityQC_00.50_{t:%Y%m%d-%H%M%S}.grib2.gz")
for k in range(0, len(F), 8):
    for f, b in zip(F[k:k + 8], pool.map(raw, F[k:k + 8])): g, v, _ = grid(gzip.decompress(b)); ec.codes_release(g); json.dump(words(v), open("w" + f[1:], "w"))
    print(k, flush=True)
print("DONE")
