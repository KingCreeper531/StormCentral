"""
Is a swirl real, or noise, folding or the edge of the data? Measures from the scan at zero alone, the same for every swirl.
No sign and no tornado is used (tilts, rain, warnings and which swirl it was play no part).

  python real.py measure <out folder of sets.py> <eye.csv> <folder>     one json and one picture file (npz) per set
"""
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import level2 as L
import lines as N
import swirl as S
from sets import sets


def measure(c, x, y):
    """The scan around a swirl: is there wind and echo at its two fastest places, and how ragged is the wind?"""
    q = S.sector(c, x, y, 22)
    if q is None:
        return None
    az, r, v, _, X, Y = q
    far = np.hypot(X - x, Y - y)
    rc, ac = np.hypot(x, y), np.arctan2(x, y)
    ac += 2 * np.pi * np.round((az[0] - ac) / (2 * np.pi))
    across, f = (az - ac)[:, None] * r, S.three(v)
    box = (np.abs(r - rc)[None, :] <= 1.5) & np.isfinite(f)
    a, b = np.where(box & (across > 0) & (across <= S.SIDE), f, -1e9), np.where(box & (across < 0) & (across >= -S.SIDE), f, 1e9)
    if a.max() < -1e8 or b.min() > 1e8:
        return None
    k = [np.unravel_index(np.argmax(a), a.shape), np.unravel_index(np.argmin(b), b.shape)]
    ref = np.full(v.shape, np.nan)
    if "REF" in c:
        d = (c["az"][:, None] - np.degrees(az)[None, :] + 180) % 360 - 180
        i = np.abs(d).argmin(0)
        j = np.clip(np.rint((r - c["REF_r"][0]) / (c["REF_r"][1] - c["REF_r"][0])).astype(int), 0, len(c["REF_r"]) - 1)
        ref = np.nan_to_num(c["REF"][np.ix_(i, j)], nan=-10)
    n, m = far <= 3, far <= 5
    med = np.where(np.isfinite(v), v, np.nan)
    pad = np.lib.stride_tricks.sliding_window_view(np.pad(med, 1, constant_values=np.nan), (3, 3)).reshape(*v.shape, 9)
    rag = np.abs(v - np.nanmedian(pad, -1))
    out = dict(cover3=np.isfinite(v[n]).mean(), cover5=np.isfinite(v[m]).mean(), ragged=np.nanmean(rag[n]), ragged90=np.nanquantile(rag[n], 0.9), echo3=np.nanmedian(ref[n]), low3=np.nanquantile(ref[n], 0.1), nyq=float(c["nyq"]))
    share, echo, extra = [], [], []
    for i, j in k:
        g = np.hypot(X - X[i, j], Y - Y[i, j]) <= 1
        share.append(np.isfinite(v[g]).mean())
        echo.append(np.nanmedian(ref[g]))
        extra.append(abs(f[i, j] - np.nanmedian(v[g])))  # how far the fastest place sticks out from its own kilometre
    out |= dict(peak_cover=min(share), peak_echo=min(echo), spike=max(extra), fast=max(abs(f[i, j]) for i, j in k) / float(c["nyq"]))
    return {a: round(float(b), 3) for a, b in out.items()}


def one(a):
    r, sw, out = a
    f = f"{out}/{r['n']:04d}"
    if os.path.exists(f + ".json"):
        return
    try:
        z = r["zero"]
        c = [c for k in N.volumes(r["site"], z - 420, z + 5).values() for c in L.volume(L.fetch(k) or b"", 0, 180.1, want=("REF", "VEL"), top=0.75) if abs(c["t"] - z) < 2 and "VEL" in c][0]
        got, keep = [], {}
        for i, s in enumerate(sw):
            got.append(measure(c, s["x"], s["y"]))
            q = S.sector(c, s["x"], s["y"], 25)
            keep[f"v{i}"] = N.grid(dict(az=np.degrees(q[0]) % 360, VEL=q[2], VEL_r=q[1]), "VEL", 15, s["x"], s["y"], 0.25).astype(np.float32)
            keep[f"e{i}"] = (N.grid(c, "REF", 15, s["x"], s["y"], 0.25) if "REF" in c else np.full_like(keep[f"v{i}"], np.nan)).astype(np.float32)
        np.savez_compressed(f + ".npz", **keep)
        json.dump(got, open(f + ".json", "w"))
    except Exception as e:
        print(r["n"], type(e).__name__, e, flush=True)


if __name__ == "__main__":
    src, eye, out = sys.argv[2:5]
    os.makedirs(out, exist_ok=True)
    Q, _ = sets(src, dict(zip(*pd.read_csv(eye)[["n", "eye"]].values.T)))
    with Pool(4) as p:
        list(p.imap_unordered(one, [(r, [own, *ot], out) for r, own, ot in Q], chunksize=1))
    print(len([f for f in os.listdir(out) if f.endswith(".json")]), "of", len(Q))
