"""
Finds tornadoes in lines: the lowest reflectivity picture before each tornado of the open days, in a drawn order.

  python lines.py <tornadoes.pkl> <storm events folder> <out folder> <from> <to>
"""
import datetime as dt
import json
import os
import pickle
import random
import sys
import warnings
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy import ndimage as ni

import level2 as L
import radar
import truth
from days import day_of

warnings.filterwarnings("ignore", category=RuntimeWarning)
HERE = os.path.dirname(os.path.abspath(__file__))
RADARS = json.load(open(f"{HERE}/radars.json"))
SITES = sorted(RADARS)
SL = np.array([RADARS[s] for s in SITES])
UTC = dt.timezone.utc
HALF = 260  # km around the radar
CLOSE = np.hypot(*np.mgrid[-4:5, -4:5]) <= 4.3


def xy(site, lat, lon):
    la, lo = RADARS[site]
    b, d, a = np.radians(lat), np.radians(np.asarray(lon) - lo), np.radians(la)
    az = np.arctan2(np.sin(d) * np.cos(b), np.cos(a) * np.sin(b) - np.sin(a) * np.cos(b) * np.cos(d))
    r = truth.km(la, lo, lat, lon)
    return r * np.sin(az), r * np.cos(az)


def grid(c, name="REF", half=HALF, x0=0.0, y0=0.0, step=1.0):
    """A cut on squares, north up (row 0 is the south), nearest gate."""
    s = np.arange(-half, half + step / 2, step)
    X, Y = np.meshgrid(x0 + s, y0 + s)
    r, a = np.hypot(X, Y), np.degrees(np.arctan2(X, Y)) % 360
    az = np.sort(c["az"])
    o = np.argsort(c["az"])
    k = np.searchsorted(az, a) % len(az)
    p = (k - 1) % len(az)
    gap = lambda q: np.abs((a - az[q] + 180) % 360 - 180)
    k = np.where(gap(p) < gap(k), p, k)
    R = c[name + "_r"]
    j = np.rint((r - R[0]) / (R[1] - R[0])).astype(int)
    ok = (j >= 0) & (j < len(R)) & (gap(k) < 1.0)
    return np.where(ok, c[name][o[k], np.clip(j, 0, len(R) - 1)], np.nan).astype(np.float32)


def shape(z, x, y, dbz):
    """The echo nearest the place: length and width in km, or None."""
    m = ni.median_filter(np.nan_to_num(z, nan=-30), 3) >= dbz
    m = ni.binary_closing(np.pad(m, 6), CLOSE)[6:-6, 6:-6]
    lab, n = ni.label(m, np.ones((3, 3)))
    s = np.arange(-HALF, HALF + 1)
    X, Y = np.meshgrid(s, s)
    near = lab[(np.hypot(X - x, Y - y) <= 10) & (lab > 0)]
    if not len(near):
        return None
    k = np.unique(near)
    k = k[np.argmax([np.sum(lab == q) for q in k])]
    P = np.stack([X[lab == k], Y[lab == k]], 1).astype(float)
    if len(P) < 30:
        return None
    w, v = np.linalg.eigh(np.cov(P.T))
    e = (P - P.mean(0)) @ v[:, 1]
    long = float(np.ptp(np.quantile(e, [0.005, 0.995]))) + 1
    return dict(long=long, wide=len(P) / long, way=float(np.degrees(np.arctan2(v[0, 1], v[1, 1])) % 180), area=len(P))


def is_line(s):
    return bool(s and s["long"] >= 100 and s["long"] >= 3 * s["wide"])


_lists = {}


def volumes(site, t0, t1):
    out = {}
    for d in {dt.datetime.fromtimestamp(t, UTC).date() for t in (t0, t1)}:
        if (site, d) not in _lists:
            _lists[(site, d)] = {}
            for icao in ("K" + site,):
                _lists[(site, d)] |= {k: v for k, v in radar.volumes(icao, d).items() if not v.endswith("_MDM")}
        out |= _lists[(site, d)]
    return {k: v for k, v in sorted(out.items()) if t0 <= k <= t1}


def lowest(key, size=2_600_000):
    r = radar.get(f"{radar.L2}/{key}", {"Range": f"bytes=0-{size - 1}"})
    cuts = [c for c in L.volume(L.plain(r.content), 0, 180.1, want=("REF",), top=0.75) if "REF" in c] if r else []
    return cuts[0] if cuts and len(cuts[0]["az"]) > 300 else None


def one(a):
    n, q, out = a
    f = f"{out}/{n:04d}"
    if os.path.exists(f + ".json"):
        return json.load(open(f + ".json"))
    row = dict(n=n, id=q["id"], day=q["day"], t0=q["t0"], lat=q["lat"], lon=q["lon"], ef=q["ef"], why=None, line=False)
    far = truth.km(SL[:, 0], SL[:, 1], q["lat"], q["lon"])
    try:
        for k in np.argsort(far)[:4]:
            if far[k] > 230:
                row["why"] = row["why"] or "no radar within 230 km"
                break
            v = volumes(SITES[k], q["t0"] - 720, q["t0"] - 1)
            c = None
            for t in sorted(v, reverse=True)[:2]:
                c = lowest(v[t])
                if c:
                    break
            if c is None:
                row["why"] = "radar off"
                continue
            z = grid(c)
            x, y = xy(SITES[k], q["lat"], q["lon"])
            s35, s40 = shape(z, x, y, 35), shape(z, x, y, 40)
            row |= dict(site=SITES[k], far=float(far[k]), rank=int(np.sum(far < far[k])), scan=c["t"], x=float(x), y=float(y), s35=s35, s40=s40, line=is_line(s35) or is_line(s40), why=None)
            i, j = int(round(y)) + HALF, int(round(x)) + HALF
            p = np.pad(z, 130, constant_values=np.nan)[i : i + 261, j : j + 261]
            np.savez_compressed(f + ".npz", z=np.clip(np.nan_to_num(p, nan=-30) + 30, 0, 110).astype("u1"))
            break
    except Exception as e:
        row["why"] = f"{type(e).__name__}: {e}"[:200]
    json.dump(row, open(f + ".json", "w"))
    return row


def tropical(folder):
    """Tornado reports whose text names a tropical system."""
    out = set()
    for y in range(2013, 2026):
        if not os.path.exists(f"{folder}/{y}.csv.gz"):
            continue
        d = pd.read_csv(f"{folder}/{y}.csv.gz", dtype=str, usecols=["EVENT_ID", "EVENT_TYPE", "EPISODE_NARRATIVE", "EVENT_NARRATIVE"])
        d = d[d.EVENT_TYPE == "Tornado"]
        w = (d.EPISODE_NARRATIVE.fillna("") + " " + d.EVENT_NARRATIVE.fillna("")).str.contains(r"tropical storm|tropical depression|tropical cyclone|hurricane [A-Z]", case=False, regex=True)
        out |= set(d.EVENT_ID[w])
    return out


def drawn(pkl, folder, half="open"):
    days = set(open(f"{HERE}/{half}-spells.txt").read().split())
    if half == "closed":
        days |= set(open(f"{HERE}/closed-early-spells.txt").read().split())
    trop = tropical(folder)
    tor = [q | {"day": day_of(q["t0"])} for q in pickle.load(open(pkl, "rb")) if day_of(q["t0"]) in days and q["id"] not in trop]
    tor.sort(key=lambda q: (q["t0"], q["id"]))
    random.Random(1).shuffle(tor)
    return tor


if __name__ == "__main__":
    pkl, folder, out, a, b = sys.argv[1:6]
    os.makedirs(out, exist_ok=True)
    tor = drawn(pkl, folder, *sys.argv[6:7])  # "closed" only once, by closed.sh
    with Pool(4) as p:
        r = list(p.imap_unordered(one, [(n, tor[n], out) for n in range(int(a), min(int(b), len(tor)))], chunksize=1))
    print(len(tor), "to draw from; looked at", len(r), "; line", sum(x["line"] for x in r), "; left out", {w: sum(x["why"] == w for x in r) for w in {x["why"] for x in r}})
