"""
What NOAA's national grids showed at each tornado's place before it touched down, and at places without a tornado in the same pictures.

  python rotation.py <tornadoes.parquet of found.py> <work> <out folder> [processes]

One parquet a day. Rows: every tornado (who 0), and FIVE places with rain of 45 dBZ or more, 100 km from every tornado of 2 hours before
to 2 hours after (who 1 to 5). Looking back, a place moves back with the rain around it. Rotation: 0.001/s, smoothed over 2.5 km.
"""
import bisect
import datetime as dt
import os
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import cv2
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../tornado-early"))
import fields as F  # noqa: E402
import grids  # noqa: E402

BACK = (30, 24, 18, 12, 6, 0)  # minutes before touchdown; 0 is kept apart, it isn't part of a trace
FIVE, FAR_KM = 5, 100
km = lambda a, b, c, d: np.hypot((a - c) * 111.195, (b - d) * 111.195 * np.cos(np.radians(a)))


def shape(ref, i, j):
    """The piece of rain of 35 dBZ and more within 6 km of the place: length and width (km), area; and the strongest echo within 10 km."""
    a, b = max(0, i - 250), max(0, j - 320)
    p = ref[a : i + 250, b : j + 320]
    k = cv2.morphologyEx((p >= 70).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    n, lab, stat, _ = cv2.connectedComponentsWithStats(k, connectivity=8)
    y, x = i - a, j - b
    near = lab[max(0, y - 3) : y + 4, max(0, x - 4) : x + 5]
    c = np.bincount(near[near > 0], minlength=n)
    top = float(p[max(0, y - 5) : y + 6, max(0, x - 6) : x + 7].max()) / 2
    if not c.any():
        return 0.0, 0.0, 0.0, top
    yy, xx = np.nonzero(lab == int(c.argmax()))
    kx = 2.2239 * np.cos(np.radians(55 - i * 0.02))
    pts = np.c_[xx * kx, yy * 2.2239].astype(np.float32)
    (_, (w, h), _) = cv2.minAreaRect(pts)
    return max(w, h), min(w, h), len(yy) * kx * 2.2239, top


def one(a):
    d, tor, others, out = a
    o = f"{out}/{d}.parquet"
    if os.path.exists(o):
        return d, "there"
    b = dt.date.fromisoformat(d)
    files = {f: sorted(x for k in (-1, 0, 1) for x in grids.listing(f"CONUS/{F.FIELDS[f]}/{b + dt.timedelta(days=k):%Y%m%d}/")) for f in ("ll", "ml", "ref")}
    when = {f: [x[0] for x in v] for f, v in files.items()}
    kept = {}

    def grid(f, t):
        """The newest file valid at t or before, not older than 5 minutes."""
        k = bisect.bisect_right(when[f], t) - 1
        if k < 0 or when[f][k] < t - 300:
            return None
        key = f, k
        if key not in kept:
            try:
                raw = grids.get(f"{grids.BUCKET}/{files[f][k][2]}").content
                kept[key] = F.coarse(raw, "ref") if f == "ref" else F.Shear(raw).sm
            except Exception:
                kept[key] = None
            while len(kept) > 40:
                kept.pop(next(iter(kept)))
        return kept[key]

    rows = []
    for x in tor.sort_values("t0").itertuples():
        now, old = grid("ref", x.t0), grid("ref", x.t0 - 720)
        if now is None or old is None:
            rows.append({"id": x.id, "who": 0})
            continue
        r = np.random.default_rng([1, zlib.crc32(str(x.id).encode())])
        i, j = np.nonzero(now >= 90)
        la, lo = F.LAT0 - (i + 0.5) * 0.02, F.LON0 + (j + 0.5) * 0.02
        ok = np.ones(len(i), bool)
        for y in others[abs(others.t0 - x.t0) < 7200].itertuples():
            ok &= km(la, lo, y.lat, y.lon) >= FAR_KM
        i, j, la, lo = i[ok], j[ok], la[ok], lo[ok]
        # One place in 0.2° squares, so that a big storm doesn't come five times.
        _, u = np.unique((i // 10) * 10000 + j // 10, return_index=True)
        pick = r.permutation(u)[:FIVE]
        P = np.r_[[[x.lat, x.lon]], np.c_[la[pick], lo[pick]]]
        I, J = np.rint((F.LAT0 - P[:, 0]) / 0.02 - 0.5).astype(int), np.rint((P[:, 1] - F.LON0) / 0.02 - 0.5).astype(int)
        kx = 2.2239 * np.cos(np.radians(P[:, 0]))
        u, v, tiles = F.motion(now, old, 720, I, J, kx)
        u, v = np.nan_to_num(u), np.nan_to_num(v)
        res = [{"id": x.id, "who": n, "lat": P[n, 0], "lon": P[n, 1], "u": u[n], "v": v[n], "tiles": tiles[n]} | dict(zip(("long", "wide", "area", "dbz"), shape(now, I[n], J[n]))) for n in range(len(P))]
        for m in BACK:
            s = m * 60
            a_, b_ = np.clip(np.rint(I + v * s / 2.2239).astype(int), 0, now.shape[0] - 1), np.clip(np.rint(J - u * s / kx).astype(int), 0, now.shape[1] - 1)
            for f in ("ll", "ml"):
                g = grid(f, x.t0 - s)
                z = np.full((len(P), 5), np.nan) if g is None else F.around(g, a_, b_, kx, np.array([5.0, 10.0])) / 25
                for n in range(len(P)):
                    res[n][f"{f}5_{m}"], res[n][f"{f}10_{m}"] = z[n, 0], z[n, 3]
        rows += res
    pd.DataFrame(rows).to_parquet(o + ".part")
    os.rename(o + ".part", o)
    return d, len(tor), "tornadoes,", len(rows), "places"


if __name__ == "__main__":
    tor, work, out = pd.read_parquet(sys.argv[1]), sys.argv[2], sys.argv[3]
    os.makedirs(out, exist_ok=True)
    sys.path[:0] = [os.path.join(HERE, "../tornado-look")]
    import glob
    import truth

    every = pd.DataFrame([{k: q[k] for k in ("t0", "lat", "lon")} for q in truth.tornadoes(sorted(glob.glob(f"{work}/events/*.csv.gz")))])
    todo = [(d, g, every[abs(every.t0 - g.t0.mean()) < 200000], out) for d, g in sorted(tor.groupby("day"), key=lambda x: -len(x[1]))]
    with ProcessPoolExecutor(int(sys.argv[4]) if len(sys.argv) > 4 else 4, mp_context=get_context("spawn")) as p:
        for r in p.map(one, todo):
            print(*r, flush=True)
