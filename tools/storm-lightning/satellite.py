"""
Part 4 of the gate: the ground network against the satellite, at 21:05 UTC on 16 of the days, for the next 30 minutes.

  PEOPLE=<census file> python satellite.py <out.json>

GLM's flashes over the lower 48 (GOES-East: 16 until 2025-04-07 15 UTC, then 19), 90 files of 20 seconds each time.
"""
import datetime as dt
import io
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import h5py
import numpy as np

import grids_at as G
from gate import DAYS, C

EAST19 = dt.datetime(2025, 4, 7, 15, tzinfo=G.UTC).timestamp()


def number(v):
    x, a = v[:], v.attrs  # packed as signed numbers that are meant unsigned
    if str(np.asarray(a.get("_Unsigned", b"false")).astype(str)).strip("[]'") == "true":
        x = x.view(x.dtype.str.replace("i", "u"))
    return x * np.ravel(a.get("scale_factor", 1.0))[0] + np.ravel(a.get("add_offset", 0.0))[0]


def flashes(raw):
    with h5py.File(io.BytesIO(raw), "r") as d:
        return np.stack([d["flash_lat"][:], d["flash_lon"][:], number(d["flash_area"]) / 1e6])


def files(a, b):
    """The files whose 20 seconds begin between a and b."""
    out, h = [], a // 3600 * 3600
    while h < b:
        w, base = dt.datetime.fromtimestamp(h, G.UTC), f"https://noaa-goes{19 if h >= EAST19 - 3599 else 16}.s3.amazonaws.com/"
        for k in re.findall("<Key>([^<]*)", G.get(base, params={"list-type": 2, "prefix": f"GLM-L2-LCFA/{w:%Y/%j/%H}/"}).text):
            t = dt.datetime.strptime(re.search(r"_s(\d{13})", k)[1], "%Y%j%H%M%S").replace(tzinfo=G.UTC).timestamp()
            out += [base + k] if a <= t < b else []
        h += 3600
    return sorted(set(out))


def one(day):
    t = G.R.O.begins(day) + 9 * 3600 + 300
    P, fs = one.P, files(t, t + 1800)
    with ThreadPoolExecutor(8) as ex:
        f = np.concatenate(list(ex.map(lambda k: flashes(G.get(k).content), fs)), 1) if fs else np.zeros((3, 0))
    s = G.Strokes(day, 30).upto(t + 1800)
    sat, ground = P.near(f[0], f[1]), P.near(*s)
    d = G.cKDTree(G.flat(f[0], f[1])).query(P.xyz)[0] if f.shape[1] else np.full(len(P.lat), 1e9)
    wide = d <= 20
    return {"files": len(fs), "flashes": int(f.shape[1]), "stroke_cells": len(s[0]), "ground": int(ground.sum()), "satellite": int(sat.sum()), "both": int((ground & sat).sum()), "ground_with_satellite_within_20": int((ground & wide).sum())}


if __name__ == "__main__":
    one.P, r = G.Places(), {}
    for d in DAYS[1::3]:
        r[d] = one(d)
        print(d, r[d], flush=True)
    json.dump(r, open(sys.argv[1], "w"))
    g, s, b, w = (np.array([x[k] for x in r.values()], float) for k in ("ground", "satellite", "both", "ground_with_satellite_within_20"))
    W = C.draws(list(r))
    f = lambda a, c: f"{100 * a.sum() / c.sum():.0f} [{', '.join(f'{100 * v:.0f}' for v in C.between((a @ W) / np.maximum(c @ W, 1e-9)))}]"
    print("of 100 places struck by the ground network's word, the satellite saw a flash within 10 km:", f(b, g), "within 20 km:", f(w, g))
    print("of 100 places with a flash from the satellite, the ground network had a stroke:", f(b, s), "; places satellite / ground", round(s.sum() / g.sum(), 1))
