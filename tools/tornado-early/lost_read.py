#!/usr/bin/env python3
"""
FOR EXPLAINING ONLY, NOTHING MAY LEARN FROM IT (the outcome chooses the places). See WHERE-LOST.md.

  python lost_read.py <work> <list of days> <out folder> [processes]

Low rotation and rain in the merged grids at each tornado's own place, every 4 minutes from 32 minutes before touchdown on.
"""
import os, sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from multiprocessing import get_context

import cv2
import numpy as np
import pandas as pd

import fields as F
import places
from truth import km, moved


def motion(f, q):
    near = f[(f.t > q["t0"] - 2100) & (f.t <= q["t0"] + 240) & f.u.notna()]
    d = km(near.lat.to_numpy(), near.lon.to_numpy(), q["lat"], q["lon"])
    for r in (40, 100, 250):
        if (d < r).sum() >= 3:
            return float(near.u[d < r].median()), float(near.v[d < r].median()), r
    return 0.0, 0.0, 0


def line(ref, la, lo):
    """Length (km) and area (km²) of the largest piece of 40 dBZ within 10 km."""
    i, j = int((F.LAT0 - la) / 0.02), int((lo - F.LON0) / 0.02)
    a, b = max(0, i - 150), max(0, j - 190)
    n, who = cv2.connectedComponents((ref[a : i + 151, b : j + 191] >= 80).astype(np.uint8), connectivity=8)
    y, x = (np.arange(who.shape[0]) + a - i) * 2.2239, (np.arange(who.shape[1]) + b - j) * 2.2239 * np.cos(np.radians(la))
    here = np.unique(who[(np.hypot(y[:, None], x[None]) <= 10) & (who > 0)])
    if not len(here):
        return 0.0, 0.0
    k = max(here, key=lambda k: (who == k).sum())
    r, c = np.nonzero(who == k)
    m = np.cov(np.stack([y[r], x[c]])) if len(r) > 2 else np.zeros((2, 2))
    return 4 * float(np.sqrt(max(np.linalg.eigvalsh(m)[-1], 0))), len(r) * 2.2239**2 * float(np.cos(np.radians(la)))


def one(work, day, out):
    o = f"{out}/{day}.parquet"
    if os.path.exists(o):
        return day, "there"
    tor = [q for q in places.O.tornadoes(work) if q["day"] == day]
    f = pd.read_parquet(f"{work}/fields/{day}.parquet", columns=["t", "lat", "lon", "u", "v"])
    D, rows, steps = F.Day(day), [], {}
    for q in tor:
        m = motion(f, q)
        for t, files in D.steps(max(D.b, D.b - F.LEAD + np.ceil((q["t0"] - 1920 - D.b + F.LEAD) / F.STEP) * F.STEP), q["t0"] + 1):
            steps.setdefault(t, (files, []))[1].append((q, m))
    for t, (files, who) in sorted(steps.items()):
        _, up, g = F.prepare(t, {k: files[k] for k in ("ll", "ref")})
        for q, (u, v, r) in who:
            s = (files["ll"][0] if files["ll"] else t) - q["t0"]
            la, lo = moved(q["lat"], q["lon"], u * s, v * s)
            x = dict(id=q["id"], t=t, before=(q["t0"] - t) / 60, lat=la, lon=lo, moved_by=r, up=up)
            if g:
                i, j = np.array([int((F.LAT0 - la) / 0.02)]), np.array([int((lo - F.LON0) / 0.02)])
                k = 2.2239 * np.cos(np.radians([la]))
                a, b = F.around(g["ll"].sm, i, j, k, np.array([3.0, 7.0]))[0], F.around(g["ref"], i, j, k, np.array([3.0, 6.6]))[0]
                x |= dict(rot3=a[0] / 25, rot7=a[3] / 25, rain=b[3] / 2)
                if q["t0"] - t < F.STEP:
                    x["long"], x["area"] = line(g["ref"], la, lo)
            rows.append(x)
    pd.DataFrame(rows, columns=["id", "t", "before", "lat", "lon", "moved_by", "up", "rot3", "rot7", "rain", "long", "area"]).to_parquet(o + ".part")
    os.rename(o + ".part", o)
    return day, f"{len(tor)} tornadoes, {len(steps)} steps"


if __name__ == "__main__":
    work, days, out = sys.argv[1], open(sys.argv[2]).read().split(), sys.argv[3]
    os.makedirs(out, exist_ok=True)
    open(f"{out}/READ-ME.txt", "w").write("For explaining only: the outcome chose these places. Nothing may learn from them.\n")
    bad = 0
    with ProcessPoolExecutor(int(sys.argv[4]) if len(sys.argv) > 4 else 2, mp_context=get_context("spawn")) as ex:
        for n, f in enumerate(as_completed([ex.submit(one, work, d, out) for d in days]), 1):
            try:
                print(n, "/", len(days), *f.result(), flush=True)
            except Exception as e:
                bad += 1
                print(n, "FAILED", type(e).__name__, e, flush=True)
    sys.exit(bool(bad))
