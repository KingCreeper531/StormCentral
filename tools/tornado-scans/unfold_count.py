"""python unfold_count.py <folder with *.fold> [out.json]: counts what UNFOLD.md defines."""
import glob
import json
import os
import struct
import sys
from multiprocessing import Pool

import numpy as np
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, f"{HERE}/../tornado-look/v2")
from turn import slope, three  # noqa: E402

WAYS = ("old", "one tilt", "volume")
PAD, S0, NEAR, WIDE = 30, 0.006, 2.5, 5.0


def read(f):
    b = open(f, "rb").read()
    n = struct.unpack("<I", b[:4])[0]
    h, at, shape = json.loads(b[4 : 4 + n]), 4 + n, None
    shape = (h["radials"], h["gates"])
    out = []
    for t, k in (("<i2", 1), ("<i2", 1), ("u1", 1), ("i1", 1), ("i1", 1), ("i1", 1)):
        size = shape[0] * shape[1] * np.dtype(t).itemsize
        out.append(np.frombuffer(b[at : at + size], t).reshape(shape))
        at += size
    v, w, z, *folds = out
    ms = lambda a: np.where(a == -32768, np.nan, a / 100.0)
    return h, ms(v), ms(w), z.astype(float) - 33, z > 0, folds


def shear(v, km):
    p = np.concatenate([v[-PAD:], v, v[:PAD]])
    return slope(three(p), km)[PAD:-PAD]


def steps(v, vn):
    """Gates with a step of more than a Nyquist velocity to the next one along or across the beam."""
    a = np.abs(np.diff(v, axis=1, append=np.nan)) > vn
    return a.astype(int) + (np.abs(v - np.roll(v, -1, 0)) > vn)


def scan(f):
    h, raw, guide, dbz, echo, folds = read(f)
    if h["radials"] < 700 or h["radials"] > 725:
        return None
    vn = np.array(h["nyquist"])[:, None]
    km = h["first"] + np.arange(h["gates"]) * h["gate"]
    k = np.round((guide - raw) / (2 * vn))
    ok = np.abs(guide - raw - 2 * k * vn) <= 0.25 * vn
    ok &= np.isfinite(raw)
    strong = np.where(echo, dbz, -99) >= 20
    span = (km >= 5) & (km <= 150)
    best = np.where(ok, raw + 2 * np.nan_to_num(k) * vn, np.nan)
    ways = [np.where(ok, raw + 2 * f_ * vn, np.nan) for f_ in folds]
    masked = lambda v: np.where(strong & span, v, np.nan)
    sg = np.nan_to_num(shear(masked(best), km), nan=0)
    sw = [np.nan_to_num(shear(masked(v), km), nan=0) for v in ways]
    st, sts = steps(best, vn), [steps(v, vn) for v in ways]
    off = [(f_ != np.nan_to_num(k)) & ok for f_ in folds]
    out = {"f": os.path.basename(f), "ms": h["ms"], "both": int(ok.sum()), "echo": int((ok & strong & span).sum()), "wrong": [int(o.sum()) for o in off], "wrong_echo": [int((o & strong & span).sum()) for o in off], "nyquist": float(np.median(vn)), "rot": [], "false": [[], [], []]}
    out["not_compared"] = float(1 - (ok & strong & span).sum() / max((np.isfinite(raw) & strong & span).sum(), 1))

    def box(i, j, r):
        """Radials (round the circle) and gates within r km."""
        a = min(int(np.ceil(r / (km[j] * np.radians(0.5)))), 60)
        g = int(round(r / h["gate"]))
        return np.ix_(np.arange(i - a, i + a + 1) % len(raw), np.arange(max(j - g, 0), min(j + g + 1, raw.shape[1])))

    def areas(s):
        lab, n = ndimage.label(s >= S0, np.ones((3, 3)))
        if not n:
            return []
        size = ndimage.sum_labels(np.ones_like(s), lab, np.arange(1, n + 1))
        top = ndimage.maximum_position(s, lab, np.arange(1, n + 1))
        got = []
        for m, (i, j) in sorted(((s[p], p) for p, q in zip(top, size) if q >= 4), key=lambda x: -x[0]):
            if all(np.hypot((j - b) * h["gate"], np.radians(((i - a + 360) % 720 - 360) * 0.5) * km[j]) > NEAR for _, a, b in got):
                got.append((m, i, j))
        return got

    def half(v, i, j):
        q = v[box(i, j, NEAR)]
        return float((np.nanmax(q) - np.nanmin(q)) / 2) if np.isfinite(q).any() else 0.0

    for m, i, j in areas(sg):
        near, wide = box(i, j, NEAR), box(i, j, WIDE)
        e = [float(s[near].max() / sg[near].max()) for s in sw]  # the same square in both: a stronger neighbor may lie in its corner
        n = max(int(ok[wide].sum()), 1)
        out["rot"].append([half(best, i, j), float(km[j]), float(m), e, [float(o[wide].sum() / n) for o in off], int(st[wide].sum()), [int(q[wide].sum()) for q in sts]])
    for x, (s, v) in enumerate(zip(sw, ways)):
        for m, i, j in areas(s):
            if sg[box(i, j, NEAR)].max() < m / 2 and half(v, i, j) >= 15:
                w = box(i, j, WIDE)
                out["false"][x].append([half(v, i, j), float(km[j]), float(m), int(st[w].sum()), int(sts[x][w].sum())])
    return out


if __name__ == "__main__":
    with Pool(4) as p:
        r = [x for x in p.imap_unordered(scan, sorted(glob.glob(f"{sys.argv[1]}/*.fold")), 4) if x]
    if len(sys.argv) > 2:
        json.dump(r, open(sys.argv[2], "w"))
    n = len(r)
    print(n, "scans; compared gates with echo", sum(x["echo"] for x in r), "; not comparable, of 100 with echo:", round(100 * np.mean([x["not_compared"] for x in r]), 1))
    rot = [q for x in r for q in x["rot"]]
    for w, name in enumerate(WAYS):
        print(f"\n{name}: {np.median([x['ms'][w] for x in r]):.0f} ms in the middle, {np.quantile([x['ms'][w] for x in r], 0.95):.0f} at the 95% mark")
        print(f"  gates a fold off: {100 * sum(x['wrong_echo'][w] for x in r) / sum(x['echo'] for x in r):.2f} of 100; scans with more than 1 of 100 off: {100 * np.mean([x['wrong_echo'][w] > 0.01 * x['echo'] for x in r]):.0f} of 100")
        for lo, hi in ((15, 25), (25, 35), (35, 999)):
            q = [z for z in rot if lo <= z[0] < hi]
            if q:
                bad = [z for z in q if abs(z[3][w] - 1) > 0.2]
                fit = [np.sign(z[5] - z[6][w]) for z in bad]
                print(f"  rotations {lo} to {hi} m/s: {len(q)}; spoiled {100 * len(bad) / len(q):.1f} of 100 (too weak {sum(z[3][w] < 0.8 for z in bad)}, too strong {sum(z[3][w] > 1.2 for z in bad)}); gates off within 5 km {100 * np.mean([z[4][w] for z in q]):.1f} of 100; at the spoiled ones the guide fits better {sum(s < 0 for s in fit)}, this way {sum(s > 0 for s in fit)}, even {sum(s == 0 for s in fit)}")
        fa = [z for x in r for z in x["false"][w]]
        for lo, hi in ((15, 25), (25, 35), (35, 999)):
            q = [z for z in fa if lo <= z[0] < hi]
            print(f"  false rotations {lo} to {hi} m/s: {100 * len(q) / n:.1f} on 100 scans; guide fits better {sum(z[3] < z[4] for z in q)}, this way {sum(z[3] > z[4] for z in q)}, even {sum(z[3] == z[4] for z in q)}")
