"""
Is a swirl real, or noise, folding or the edge of the data? Measures from the scan at zero alone, the same for every swirl.
No sign and no tornado is used (tilts, rain, warnings and which swirl it was play no part).

  python real.py measure <out folder of sets.py> <eye.csv> <folder>     one json and one picture file (npz) per set
  python real.py keep <signs.parquet> <folder> <out.parquet> [only.csv]  the sign table with only the real ones, in sets that still have both sides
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


def real(q):
    """Fixed on 240 blind readings of open days (look60.csv, look180.csv): ragged wind and gaps mean false. No other measure helped."""
    return q is not None and 6.43 + 4.38 * np.log(q["ragged"]) - 9.28 * q["cover5"] <= -0.99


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


def keep(d, folder):
    """The rows of a set stand in the order of sets(): the tornado's swirl, then the others."""
    ok = {}
    for n, g in d.groupby("set", sort=False):
        q = json.load(open(f"{folder}/{n:04d}.json"))
        assert len(q) == len(g) and g.tor.iloc[0]
        ok |= dict(zip(g.index, map(real, q)))
    d = d[pd.Series(ok).reindex(d.index)]
    n = d.groupby("set").tor.agg(["sum", "size"])
    return d[d.set.isin(n.index[(n["sum"] == 1) & (n["size"] > 1)])]


if __name__ == "__main__":
    if sys.argv[1] == "keep":
        d = pd.read_parquet(sys.argv[2])
        d["tor"] = d.tor.astype(bool)
        q = keep(d.reset_index(drop=True), sys.argv[3])
        q.to_parquet(sys.argv[4])
        if len(sys.argv) > 5:
            i = d.reset_index(drop=True).groupby("set").cumcount()
            pd.DataFrame(dict(n=q.set, i=i[q.index])).to_csv(sys.argv[5], index=False)
        print("sets", d.set.nunique(), "->", q.set.nunique(), "| days", q.day.nunique(), "spells", q.spell.nunique(), "| others in a set, mean", round((~q.tor).sum() / q.set.nunique(), 1))
        sys.exit()
    src, eye, out = sys.argv[2:5]
    os.makedirs(out, exist_ok=True)
    Q, _ = sets(src, dict(zip(*pd.read_csv(eye)[["n", "eye"]].values.T)))
    with Pool(4) as p:
        list(p.imap_unordered(one, [(r, [own, *ot], out) for r, own, ot in Q], chunksize=1))
    print(len([f for f in os.listdir(out) if f.endswith(".json")]), "of", len(Q))
