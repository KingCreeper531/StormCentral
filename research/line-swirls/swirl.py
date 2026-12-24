"""
Step 1: was there a swirl before the tornado, and how often does the same search find one elsewhere along the same line?

  python swirl.py <tornadoes.pkl> <storm events folder> <lines folder> <out folder> [first] [last]
"""
import csv
import json
import os
import pickle
import sys
import warnings
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
from numba import njit
from scipy import ndimage as ni

import level2 as L
import lines as N
import truth

warnings.filterwarnings("ignore", category=RuntimeWarning)
BACK, AFTER, REACH, SIDE = 35 * 60, 12 * 60, 6.0, 3.5
HERE = os.path.dirname(os.path.abspath(__file__))


@njit(cache=True)
def shear(v, az, rng, half_km=1.25, half_r=0.5):
    """Azimuthal shear, 1/s, by a plane fitted to the velocities around each gate (from storm-twins/look.py). az in radians."""
    n, m = v.shape
    out = np.full((n, m), np.nan)
    dr = rng[1] - rng[0]
    kr = max(1, int(round(half_r / dr)))
    daz = (az[-1] - az[0]) / (n - 1)
    for j in range(kr, m - kr):
        ka = min(max(1, int(round(half_km / (rng[j] * daz)))), 14)
        for i in range(ka, n - ka):
            if np.isnan(v[i, j]):
                continue
            s0 = sx = sy = sxx = syy = sxy = sv = sxv = syv = 0.0
            for a in range(i - ka, i + ka + 1):
                x = (az[a] - az[i]) * rng[j]
                for b in range(j - kr, j + kr + 1):
                    w = v[a, b]
                    if np.isnan(w):
                        continue
                    y = (b - j) * dr
                    s0 += 1; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y
                    sv += w; sxv += x * w; syv += y * w
            if s0 < 0.6 * (2 * ka + 1) * (2 * kr + 1):
                continue
            A, B, C = sxx - sx * sx / s0, syy - sy * sy / s0, sxy - sx * sy / s0
            D, E = sxv - sx * sv / s0, syv - sy * sv / s0
            det = A * B - C * C
            if det <= 1e-9:
                continue
            out[i, j] = (D * B - E * C) / det / 1000
    return out


def sector(c, x, y, km=22):
    """The part of a cut around a place: azimuths in radians (rising), ranges, unfolded wind, folded-range mask, east, north."""
    r0, a0 = np.hypot(x, y), np.degrees(np.arctan2(x, y))
    half = np.degrees(np.arcsin(min(0.95, km / max(r0, km * 1.05))))
    d = (c["az"] - a0 + 180) % 360 - 180
    i = np.flatnonzero(np.abs(d) <= half)
    i = i[np.argsort(d[i])]
    j = np.flatnonzero(np.abs(c["VEL_r"] - r0) <= km)
    if len(i) < 8 or len(j) < 20:
        return None
    v = c["VEL"][np.ix_(i, j)].astype(np.float32)
    if "REF" in c:
        k = np.clip(np.rint((c["VEL_r"][j] - c["REF_r"][0]) / (c["REF_r"][1] - c["REF_r"][0])).astype(int), 0, len(c["REF_r"]) - 1)
        v = np.where(np.nan_to_num(c["REF"][np.ix_(i, k)], nan=-99) >= 5, v, np.nan)
    az, r = np.radians(a0 + d[i]), c["VEL_r"][j].astype(float)
    return az, r, L.dealias(v, c["nyq"]), c["FOLD"][np.ix_(i, j)], r * np.sin(az)[:, None], r * np.cos(az)[:, None]


def three(v):
    a = np.stack([np.roll(v, 1, 1), v, np.roll(v, -1, 1)])
    a[0, :, 0] = np.nan
    a[2, :, -1] = np.nan
    return np.where(np.isfinite(a).sum(0) >= 2, np.nanmedian(a, 0), np.nan)


def look(c, x, y, reach=REACH):
    """The strongest cyclonic shear within `reach` km of a place: what it is, or why there's nothing."""
    out = dict(t=c["t"], el=round(c["el"], 2), h=round(float(L.height(np.hypot(x, y), c["el"])), 2), vrot=None, why=None)
    s = sector(c, x, y)
    if s is None:
        return out | dict(why="no wind")
    az, r, v, fold, X, Y = s
    far = np.hypot(X - x, Y - y)
    m = far <= reach
    out |= dict(have=round(float(np.isfinite(v[m]).mean()), 2), fold=round(float(fold[m].mean()), 2))
    if out["have"] < 0.25:
        return out | dict(why="range folded" if out["fold"] > 0.3 else "no wind")
    s = shear(v.astype(float), az, r)
    z = np.where(m, s, np.nan)
    if not np.nanmax(np.where(np.isfinite(z), z, -1)) > 0:
        return out | dict(why="no shear")
    i, j = np.unravel_index(np.nanargmax(z), z.shape)
    near = (np.hypot(X - X[i, j], Y - Y[i, j]) <= 2) & (s >= z[i, j] / 2)
    w = np.where(near, s, 0)
    xc, yc = float((w * X).sum() / w.sum()), float((w * Y).sum() / w.sum())
    if L.jumps(v, c["nyq"], np.hypot(X - xc, Y - yc) <= 4):
        return out | dict(why="unfolding")
    rc, ac = np.hypot(xc, yc), np.arctan2(xc, yc)
    ac += 2 * np.pi * np.round((az[0] - ac) / (2 * np.pi))
    across, f = (az - ac)[:, None] * r, three(v)
    box = (np.abs(r - rc)[None, :] <= 1.5) & np.isfinite(f)
    a, b = np.where(box & (across > 0) & (across <= SIDE), f, -1e9), np.where(box & (across < 0) & (across >= -SIDE), f, 1e9)
    if a.max() < -1e8 or b.min() > 1e8:
        return out | dict(why="no wind")
    p, q = np.unravel_index(np.argmax(a), a.shape), np.unravel_index(np.argmin(b), b.shape)
    return out | dict(vrot=round(float(a[p] - b[q]) / 2, 2), wide=round(float(np.hypot(X[p] - X[q], Y[p] - Y[q])), 2), shear=round(float(z[i, j]), 5), x=round(xc, 2), y=round(yc, 2), nyq=c["nyq"])


def drift(a, b, dt, x, y, half=70):
    """How the echo moved between two reflectivity cuts, km/s east and north, around a place in the later one."""
    g = [np.clip(np.nan_to_num(ni.gaussian_filter(np.nan_to_num(N.grid(c, "REF", half, x, y), nan=0), 1)), 15, 60) - 15 for c in (a, b)]
    w = np.hanning(g[0].shape[0])
    w = np.outer(w, w)
    A, B = (q * w - (q * w).mean() for q in g)
    n = 2 * A.shape[0]
    cc = np.fft.fftshift(np.fft.irfft2(np.conj(np.fft.rfft2(A, (n, n))) * np.fft.rfft2(B, (n, n)), (n, n)))
    s = np.arange(n) - n // 2
    SX, SY = np.meshgrid(s, s)
    cc = np.where(np.hypot(SX, SY) <= 0.045 * dt, cc, -np.inf)
    i, j = np.unravel_index(np.argmax(cc), cc.shape)
    return float(SX[i, j] / dt), float(SY[i, j] / dt)


def spots(z, x, y, u, v, t, tor, site, n, want=4):
    """Other places at the front of the same line: same distance from the radar within 20 km, 20 km from any tornado. At time t."""
    m = ni.median_filter(np.nan_to_num(z, nan=-30), 3) >= 35
    m = ni.binary_closing(np.pad(m, 6), N.CLOSE)[6:-6, 6:-6]
    lab, _ = ni.label(m, np.ones((3, 3)))
    s = np.arange(-N.HALF, N.HALF + 1)
    X, Y = np.meshgrid(s, s)
    near = lab[(np.hypot(X - x, Y - y) <= 12) & (lab > 0)]
    if not len(near):
        return []
    line = np.isin(lab, np.unique(near))
    sp = max(np.hypot(u, v), 1e-6)
    ahead = ni.shift(line.astype(float), (-6 * v / sp, -6 * u / sp), order=0) > 0.5
    ok = line & ~ahead & (np.abs(np.hypot(X, Y) - np.hypot(x, y)) <= 20) & (np.hypot(X, Y) >= 10) & (np.hypot(X - x, Y - y) >= 20)
    for q in tor:
        if abs(q["t0"] - t) <= 2700 or q["t0"] <= t <= q["t1"]:
            a, b = N.xy(site, q["lat"], q["lon"])
            ok &= np.hypot(X - (a + u * (t - q["t0"])), Y - (b + v * (t - q["t0"]))) >= 20
    P, got = np.argwhere(ok), []
    np.random.default_rng(n).shuffle(P)
    for i, j in P:
        if all(np.hypot(X[i, j] - a, Y[i, j] - b) >= 12 for a, b in got):
            got.append((float(X[i, j]), float(Y[i, j])))
            if len(got) == want:
                break
    return got


def one(a):
    r, tor, out = a
    f = f"{out}/{r['n']:04d}"
    if os.path.exists(f + ".json"):
        return
    T = r["t0"]
    vs = N.volumes(r["site"], T - BACK - 330, T + AFTER)
    low, first = [], []
    with ThreadPoolExecutor(1) as ex:
        todo = [ex.submit(L.fetch, k) for k in vs.values()]
        for q in todo:
            b = q.result()
            cuts = L.volume(b, 0, 180.1, want=("REF", "VEL"), top=0.75) if b else []
            ref = [c for c in cuts if "REF" in c and len(c["az"]) > 300]
            if ref:
                first.append(ref[0])
            low += [c for c in cuts if "VEL" in c and len(c["az"]) > 300 and T - BACK <= c["t"] <= T + AFTER]
    before = [c for c in first if c["t"] <= T + 60]
    row = {k: r[k] for k in ("n", "id", "day", "t0", "ef", "site", "far", "x", "y")}
    if len(before) >= 2 and low:
        b = before[-1]
        a = min(before[:-1], key=lambda c: abs(b["t"] - c["t"] - 600))
        u, v = drift(a, b, b["t"] - a["t"], r["x"], r["y"])
        row |= dict(u=u, v=v)
        t = b["t"]
        at = [(r["x"] + u * (t - T), r["y"] + v * (t - T))]
        at += spots(N.grid(b), *at[0], u, v, t, tor, r["site"], r["n"])
        row["spots"] = [dict(x=p, y=q, tor=not i, scans=[look(c, p + u * (c["t"] - t), q + v * (c["t"] - t)) for c in sorted(low, key=lambda c: c["t"])]) for i, (p, q) in enumerate(at)]
        last = [c for c in low if c["t"] <= T - 60]
        if last:
            c, keep = max(last, key=lambda c: c["t"]), {}
            for i, (p, q) in enumerate(at[:2]):
                p, q = p + u * (c["t"] - t), q + v * (c["t"] - t)
                s = sector(c, p, q)
                if s is not None:
                    d = dict(az=np.degrees(s[0]) % 360, VEL=s[2], VEL_r=s[1])
                    e = {"az": c["az"], "REF": c["REF"], "REF_r": c["REF_r"]} if "REF" in c else None
                    keep[f"v{i}"] = N.grid(d, "VEL", 15, p, q, 0.25)
                    if e:
                        keep[f"z{i}"] = N.grid(e, "REF", 15, p, q, 0.25)
                    keep[f"g{i}"] = np.array([p, q])
            np.savez_compressed(f + ".npz", **keep)
    json.dump(row, open(f + ".json", "w"))


def safe(a):
    try:
        one(a)
    except Exception as e:
        print(a[0]["n"], type(e).__name__, e, flush=True)


if __name__ == "__main__":
    pkl, folder, src, out = sys.argv[1:5]
    a, b = (int(x) for x in sys.argv[5:7]) if len(sys.argv) > 6 else (0, 10**9)
    os.makedirs(out, exist_ok=True)
    pick = [int(q["n"]) for q in csv.DictReader(open(f"{HERE}/step1-lines.csv")) if q["eye"] == "line"][a:b]
    tor = pickle.load(open(pkl, "rb"))
    jobs = []
    for n in pick:
        r = json.load(open(f"{src}/{n:04d}.json"))
        jobs.append((r, [q for q in tor if abs(q["t0"] - r["t0"]) < 7200], out))
    with Pool(4) as p:
        list(p.imap_unordered(safe, jobs, chunksize=1))
