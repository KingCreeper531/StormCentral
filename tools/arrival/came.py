"""
What NOAA's picture had over each place, every 2 minutes from the moment to 90 minutes later: came.py <folder> [processes]

For each moment a file with, per place: `s3`, the strength over the place (the dBZ that at least 4 square km within 3 km reach; the
app's rule in reading.ts), `s10` the same within 10 km, and `sent`: what would be over it if the picture just moved on as in the
last 30 minutes (the rival). -99: no echo, -128: no radar sees it or no scan.
"""
import json
import os
import struct
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np

import mrms

PRODUCT, STEP, AHEAD, BACK = "MergedBaseReflectivityQC_00.50", 2, 90, 30
KM, NORTH, WEST = 1.11195, 54.995, -129.995  # a pixel is 0.01 degrees
NEED_KM2 = 4


def disks(lat, r):
    """The pixels within r km of a place: offsets, and how many of them make 4 square km."""
    c = np.cos(np.radians(lat))
    n, m = int(r / KM) + 1, int(r / KM / c.min()) + 1
    y, x = (a.ravel() for a in np.mgrid[-n : n + 1, -m : m + 1])
    return y, x, (y * KM) ** 2 + (x * KM * c[:, None]) ** 2 <= r * r, np.ceil(NEED_KM2 / (KM * KM * c)).astype(int)


def strength(img, row, col, disk):
    y, x, inside, need = disk
    v = img[np.clip(row[:, None] + y, 0, img.shape[0] - 1), np.clip(col[:, None] + x, 0, img.shape[1] - 1)]
    v = np.where(inside, v, -999)
    return np.take_along_axis(-np.sort(-v, 1), need[:, None] - 1, 1)[:, 0]


def short(v):
    return np.where(v <= -900, -128, np.clip(np.round(v), -99, 99)).astype(np.int8)


def scan(w, have, sec):
    k = min(have, key=lambda s: abs(s - sec - 30), default=None)  # stamps run up to 59 s after the even minute
    if k is None or abs(k - sec - 30) > 90:
        return None
    o = f"{w}/mrms/{os.path.basename(have[k])}"
    if not os.path.exists(o):
        b = mrms.get(mrms.S3 + have[k])
        with open(o + ".part", "wb") as f:
            f.write(b)
        os.rename(o + ".part", o)
    try:
        return mrms.decode(open(o, "rb").read())
    except (ValueError, AssertionError, EOFError, OSError, struct.error, zlib.error) as e:  # cut short in the archive
        print("broken, counted as missing:", os.path.basename(o), type(e).__name__, flush=True)
        return None


def shifts(old, new, row, col):
    """How far the 200 km around each place moved, in pixels a minute; NaN with too little rain to tell."""
    small = lambda a: cv2.resize(np.maximum(a, 0), None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    old, new = (np.where(a >= 15, a, 0).astype(np.float32) for a in (small(old), small(new)))
    half, far = 45, 33  # 100 km, and 73 km in 30 minutes: 90 mph
    pad = half + far
    old, new = np.pad(old, pad), np.pad(new, pad)
    out = np.full((len(row), 2), np.nan)
    for i, (r, c) in enumerate(zip(row // 2 + pad, col // 2 + pad)):
        a = old[r - half : r + half + 1, c - half : c + half + 1]
        if (a >= 20).sum() < 25:  # about 100 square km
            continue
        m = cv2.matchTemplate(new[r - pad : r + pad + 1, c - pad : c + pad + 1], a, cv2.TM_CCORR_NORMED)
        y, x = np.unravel_index(int(np.argmax(m)), m.shape)
        out[i] = (y - far) * 2 / BACK, (x - far) * 2 / BACK
    return out


def one(a):
    w, day, t, places = a
    o = f"{w}/came/{day}.npz"
    if os.path.exists(o):
        return None
    cv2.setNumThreads(1)
    lat, lon = places.T
    row, col = np.round((NORTH - lat) * 100).astype(int), np.round((lon - WEST) * 100).astype(int)
    d3, d10 = disks(lat, 3), disks(lat, 10)
    import datetime as dt

    base, have = t - t % 120, {}  # scans come on even minutes
    for k in (-1, 0, 1):
        x = dt.datetime.fromtimestamp(base, dt.timezone.utc).date() + dt.timedelta(k)
        z = int(dt.datetime(x.year, x.month, x.day, tzinfo=dt.timezone.utc).timestamp())
        if z - 200 <= base + AHEAD * 60 and base - BACK * 60 <= z + 86600:
            have |= {z + s: key for s, key in mrms.listing(f"{x:%Y%m%d}", PRODUCT).items()}
    n = AHEAD // STEP + 1
    s3, s10, sent = (np.full((k, len(lat)), -128, np.int8) for k in (n, n, 31))
    for k in range(n):
        img = scan(w, have, base + k * STEP * 60)
        if img is None:
            continue
        s3[k], s10[k] = short(strength(img, row, col, d3)), short(strength(img, row, col, d10))
        if k == 0:
            old = scan(w, have, base - BACK * 60)
            if old is not None:
                v = shifts(old, img, row, col)
                go = np.isfinite(v[:, 0])
                for j in range(31):
                    back = np.round(np.nan_to_num(v) * j * STEP).astype(int)
                    sent[j] = np.where(go, short(strength(img, row - back[:, 0], col - back[:, 1], d3)), -99)
    np.savez_compressed(o + ".part.npz", s3=s3, s10=s10, sent=sent, base=base)
    os.rename(o + ".part.npz", o)
    return f"{day} missing scans {int((s3 == -128).all(1).sum())}, heavy now at {int((s3[0] >= 50).sum())}"


if __name__ == "__main__":
    w = sys.argv[1]
    d = json.load(open(f"{w}/drawn.json"))
    os.makedirs(f"{w}/came", exist_ok=True), os.makedirs(f"{w}/mrms", exist_ok=True)
    p = np.array([x[:2] for x in d["places"]])
    with ProcessPoolExecutor(int(sys.argv[2]) if len(sys.argv) > 2 else 4) as pool:
        for x in pool.map(one, [(w, m["day"], m["t"], p) for m in d["moments"]]):
            if x:
                print(x, flush=True)
    print("done")
