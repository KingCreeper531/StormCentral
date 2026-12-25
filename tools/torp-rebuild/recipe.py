"""
Our rebuild of TORP's published recipe: from one lowest scan to objects with their predictors. RECIPE.md says where each step comes from.

  work = prepare(scan)                      unfolded velocity, 3 x 3 medians, azimuthal shear, the reflectivity mask
  objects(work)                             the automatic objects: [(ray, gate, shear, gates)]
  nearest_peak(work, lat, lon, km)          the strongest shear around a place, for reports
  predictors(work, ray, gate)               NAMES' values
"""
import os
import struct
import subprocess
import threading
import zlib

import numpy as np
from numba import njit

from level2 import DR, NG, R0

GRADIENTS = ("VEL", "SW", "REF", "ZDR", "PHI", "RHO")
STATS = ("min", "p25", "med", "p75", "max")
NAMES = [f"{f}_{k}_{s}" for f in GRADIENTS for k in ("val", "az", "ran", "tot") for s in STATS] + ["range_bin"]
ACROSS = 2000.0  # metres across the beams for the azimuthal shear
RADIUS, SHEAR, LEAST, MERGE, FAR = 2500.0, 0.006, 4, 9000.0, 160_000.0

# TORP's own 62 of them (Table 2 of the paper, the distance included). az of VEL is AzShear, ran is DivShear, VEL_val is |V|.
TABLE2 = (
    "VEL_az_p25 VEL_az_max VEL_az_med VEL_az_min VEL_ran_p75 VEL_ran_max VEL_ran_med VEL_ran_min PHI_az_med PHI_ran_p25 PHI_ran_p75 PHI_ran_med PHI_ran_min "
    "PHI_tot_max PHI_tot_med PHI_tot_min PHI_val_max PHI_val_min range_bin REF_az_max REF_az_med REF_az_min REF_ran_med REF_ran_min REF_tot_max REF_tot_min REF_val_max REF_val_min "
    "RHO_az_p25 RHO_az_p75 RHO_az_med RHO_ran_med RHO_tot_max RHO_tot_min RHO_val_max RHO_val_med RHO_val_min SW_az_p25 SW_az_p75 SW_az_med SW_az_min SW_ran_p25 SW_ran_p75 SW_ran_med SW_ran_min SW_tot_min SW_val_max SW_val_min "
    "VEL_tot_p25 VEL_tot_min VEL_val_max VEL_val_med VEL_val_min ZDR_az_med ZDR_ran_p25 ZDR_ran_p75 ZDR_ran_med ZDR_ran_min ZDR_tot_min ZDR_val_max ZDR_val_med ZDR_val_min"
).split()


# ---- unfolding ----


class Unfolder:
    """The app's own unfolding (unfold.ts) in a Node process. A scan it fails on is None."""

    def __init__(self):
        self.p = subprocess.Popen(["node", f"{os.path.dirname(os.path.abspath(__file__))}/unfold.cjs"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def __call__(self, v, nyq, first, el):
        ok = np.isfinite(v)
        vn = np.where(np.isfinite(nyq) & (nyq > 4), nyq, np.nanmedian(nyq)).astype("<f4")
        level = np.where(ok, np.clip(np.round(np.nan_to_num(v) * 2) + 129, 2, 255), 0).astype(np.uint8)
        # Written beside the reading, or both sides wait for each other.
        t = threading.Thread(target=lambda: (self.p.stdin.write(struct.pack("<HHff", *v.shape, first, el) + vn.tobytes() + level.tobytes()), self.p.stdin.flush()))
        t.start()
        b = self.p.stdout.read(v.size)
        t.join()
        if len(b) < v.size:
            raise RuntimeError("the unfolding stopped")
        k = np.frombuffer(b, np.int8).reshape(v.shape)
        if k[0, 0] == -128:
            raise ValueError("couldn't be unfolded")
        return np.where(ok, v + 2 * k * vn[:, None], np.nan).astype(np.float32)


_unfolder = None


def unfold(v, nyq, first=R0 / 1000, el=0.5):
    global _unfolder
    if _unfolder is None or _unfolder.p.poll() is not None:
        _unfolder = Unfolder()
    return _unfolder(v, nyq, first, el)


# ---- medians, slopes ----


@njit(cache=True)
def median3(x):
    """3 x 3 median where at least five of the eight gates around are there (Mahalik and others 2019, section 2); fills single gaps."""
    na, ng = x.shape
    out = np.full((na, ng), np.nan, np.float32)
    w = np.empty(9, np.float32)
    for a in range(na):
        for g in range(1, ng - 1):
            n = 0
            for da in (-1, 0, 1):
                row = x[(a + da) % na]
                for dg in (-1, 0, 1):
                    y = row[g + dg]
                    if y == y:
                        # Sorted as it comes in.
                        k = n
                        while k > 0 and w[k - 1] > y:
                            w[k] = w[k - 1]
                            k -= 1
                        w[k] = y
                        n += 1
            c = x[a, g]
            if n - (1 if c == c else 0) >= 5:
                out[a, g] = w[n // 2] if n % 2 else (w[n // 2 - 1] + w[n // 2]) / 2
    return out


@njit(cache=True)
def _half(g, na, across):
    """Rays to each side in a kernel `across` metres wide: at least one, at most 25 (51 rays)."""
    return max(1, min(25, int(across / 2 / ((R0 + g * DR) * 2 * np.pi / na))))


@njit(cache=True)
def slope(x, a, g, across, deep, need):
    """The least squares plane over a kernel: its slopes along the azimuth (clockwise) and the range, per metre. NaN with under `need` of the kernel there."""
    na, ng = x.shape
    ha, hg = _half(g, na, across), max(1, int(deep / 2 / DR))
    s = t = tt = r = rr = rt = u = ur = ut = 0.0
    dth = 2 * np.pi / na
    for da in range(-ha, ha + 1):
        row = x[(a + da) % na]
        for dg in range(-hg, hg + 1):
            j = g + dg
            if j < 0 or j >= ng:
                continue
            y = float(row[j])
            if y != y:
                continue
            dt, dr = (R0 + j * DR) * da * dth, dg * DR
            s += 1; t += dt; tt += dt * dt; r += dr; rr += dr * dr; rt += dr * dt
            u += y; ur += y * dr; ut += y * dt
    if s < need * (2 * ha + 1) * (2 * hg + 1):
        return np.nan, np.nan
    # Around the means, the plane has two unknowns.
    tt -= t * t / s; rr -= r * r / s; rt -= r * t / s; ut -= u * t / s; ur -= u * r / s
    d = tt * rr - rt * rt
    if d <= 1e-6 * tt * rr or d <= 0:
        return np.nan, np.nan
    return (ut * rr - ur * rt) / d, (ur * tt - ut * rt) / d


@njit(cache=True)
def shear(v, need, across=2500.0):
    na, ng = v.shape
    out = np.full((na, ng), np.nan, np.float32)
    for a in range(na):
        for g in range(ng):
            if v[a, g] == v[a, g]:
                out[a, g] = slope(v, a, g, across, 750.0, need)[0]
    return out


# ---- the mask, the objects ----


@njit(cache=True)
def _despeckle(m, need):
    na, ng = m.shape
    out = np.zeros((na, ng), np.bool_)
    for a in range(na):
        for g in range(ng):
            if m[a, g]:
                n = -1
                for da in (-1, 0, 1):
                    for dg in (-1, 0, 1):
                        if 0 <= g + dg < ng and m[(a + da) % na, g + dg]:
                            n += 1
                out[a, g] = n >= need
    return out


@njit(cache=True)
def _dilate(m, metres):
    na, ng = m.shape
    out = np.zeros((na, ng), np.bool_)
    hg = int(metres / DR)
    for a in range(na):
        for g in range(ng):
            if m[a, g]:
                ha = max(1, min(25, int(metres / ((R0 + g * DR) * 2 * np.pi / na))))
                for da in range(-ha, ha + 1):
                    for j in range(max(0, g - hg), min(ng, g + hg + 1)):
                        out[(a + da) % na, j] = True
    return out


@njit(cache=True)
def _areas(m):
    """For every gate of the mask the size (km2) of the connected area it belongs to."""
    na, ng = m.shape
    out = np.zeros((na, ng), np.float32)
    seen = np.zeros((na, ng), np.bool_)
    P, Q = np.empty(na * ng, np.int64), np.empty(na * ng, np.int64)
    gate = DR * 2 * np.pi / na / 1e6
    for a in range(na):
        for g in range(ng):
            if not m[a, g] or seen[a, g]:
                continue
            n, k, size = 1, 0, 0.0
            P[0], Q[0] = a, g
            seen[a, g] = True
            while k < n:
                p, q = P[k], Q[k]
                k += 1
                size += (R0 + q * DR) * gate
                for da in (-1, 0, 1):
                    i = (p + da) % na
                    for j in range(max(0, q - 1), min(ng, q + 2)):
                        if m[i, j] and not seen[i, j]:
                            seen[i, j] = True
                            P[n], Q[n] = i, j
                            n += 1
            for k in range(n):
                out[P[k], Q[k]] = size
    return out


SIZES = (0, 10, 50, 200)  # km2
SIZE = 0  # the one in use


def masks(ref, metres=1000.0):
    """Median-filtered reflectivity of 20 dBZ and more, despeckled twice (single gates, then areas under a size), grown by a kilometre. One mask for each size."""
    with np.errstate(invalid="ignore"):
        m = _despeckle(_despeckle(ref >= 20, 4), 4)
    a = _areas(m)
    return {k: _dilate(m & (a >= k), metres) for k in SIZES}


@njit(cache=True)
def _objects(az, m, least, thr):
    """Groups of touching gates over the threshold: their strongest gate and size."""
    na, ng = az.shape
    seen = np.zeros((na, ng), np.bool_)
    out = []
    for a in range(na):
        for g in range(ng):
            if seen[a, g] or not (az[a, g] >= thr) or not m[a, g]:
                continue
            stack, n, best, ba, bg = [(a, g)], 0, -1.0, a, g
            seen[a, g] = True
            while stack:
                p, q = stack.pop()
                n += 1
                if az[p, q] > best:
                    best, ba, bg = az[p, q], p, q
                for da in (-1, 0, 1):
                    for dg in (-1, 0, 1):
                        i, j = (p + da) % na, q + dg
                        if 0 <= j < ng and not seen[i, j] and az[i, j] >= thr and m[i, j]:
                            seen[i, j] = True
                            stack.append((i, j))
            if n >= least:
                out.append((ba, bg, float(best), n))
    return out


def prepare(s, need=2 / 3):
    w = {k: median3(s[k]) for k in ("SW", "REF", "ZDR", "PHI", "RHO")}
    w["raw"] = unfold(s["VEL"], s["nyq"], el=s["el"])
    w["VEL"] = median3(w["raw"])
    w["need"], w["naz"] = need, s["naz"]
    # The repair (scale.py): the shear comes from the velocity as unfolded, not smoothed, over 2,000 m.
    w["shear"] = shear(w["raw"], need, ACROSS)
    w["masks"] = masks(w["REF"])
    w["mask"] = w["masks"][SIZE]
    return w


def xy(w, a, g):
    r, t = R0 + np.asarray(g) * DR, np.radians((np.asarray(a) + 0.5) * 360 / w["naz"])
    return r * np.sin(t), r * np.cos(t)


def objects(w, thr=SHEAR, least=LEAST, merge=MERGE, far=FAR, size=None):
    """The strongest first; a weaker one within `merge` metres of a stronger one belongs to that one. merge=None: the paper's text, twice the beam spacing where that is less than 9 km."""
    found = sorted(_objects(w["shear"], w["mask"] if size is None else w["masks"][size], least, thr), key=lambda o: -o[2]) if np.isfinite(w["shear"]).any() else []
    out, at = [], []
    for o in found:
        if R0 + o[1] * DR > far:
            continue
        x, y = xy(w, o[0], o[1])
        m = min(MERGE, 2 * (R0 + o[1] * DR) * 2 * np.pi / w["naz"]) if merge is None else merge
        if all((x - p) ** 2 + (y - q) ** 2 > m**2 for p, q in at):
            out.append(o)
            at.append((x, y))
    return out


def nearest_peak(w, x, y, metres):
    """The strongest shear within some metres of a place (metres east and north of the radar): (ray, gate, shear) or None."""
    a, g = np.arange(w["naz"])[:, None], np.arange(NG)[None, :]
    X, Y = xy(w, a, g)
    s = np.where((X - x) ** 2 + (Y - y) ** 2 <= metres**2, w["shear"], np.nan)
    if not np.isfinite(s).any():
        return None
    k = int(np.nanargmax(s))
    return k // NG, k % NG, float(s.flat[k])


@njit(cache=True)
def _around(na, a, g):
    """The gates within 2.5 km."""
    r0, dth = R0 + g * DR, 2 * np.pi / na
    A, G = [], []
    for j in range(max(0, g - 10), min(NG, g + 11)):
        r = R0 + j * DR
        for da in range(-(na // 2) + 1, na // 2):
            if abs(da) * dth * min(r, r0) > 2.6 * RADIUS:
                continue
            if r * r + r0 * r0 - 2 * r * r0 * np.cos(da * dth) <= RADIUS**2:
                A.append((a + da) % na)
                G.append(j)
    return np.array(A), np.array(G)


@njit(cache=True)
def _slopes(x, A, G, need, wide, deep):
    """Azimuthal slope with the wide kernel, range slope with the deep one, and the length of both together."""
    out = np.full((3, len(A)), np.nan)
    for i in range(len(A)):
        if x[A[i], G[i]] != x[A[i], G[i]]:
            continue
        s = slope(x, A[i], G[i], wide, 750.0, need)[0]
        d = slope(x, A[i], G[i], 750.0, deep, need)[1]
        out[0, i], out[1, i], out[2, i] = s, d, np.sqrt(s * s + d * d)
    return out


def predictors(w, a, g, wide=2500.0, deep=1500.0, masked=False):
    """wide, deep: the kernels of the fields other than velocity. masked: only gates inside the reflectivity mask."""
    A, G = _around(w["naz"], a, g)
    if masked:
        k = w["mask"][A, G]
        A, G = A[k], G[k]
    out = []
    for f in GRADIENTS:
        v = w[f][A, G]
        if f == "VEL":
            v = np.abs(v)
        three = _slopes(w[f], A, G, w["need"], *((2500.0, 1500.0) if f == "VEL" else (wide, deep)))
        if f == "VEL":
            three[0] = w["shear"][A, G]
        for q in (v, *three):
            q = q[np.isfinite(q)]
            out += list(np.percentile(q, (0, 25, 50, 75, 100))) if len(q) else [np.nan] * 5
    out.append(float((R0 + g * DR) // 20000))
    return np.array(out, np.float32)


SCALE = {"raw": (2, 0), "SW": (2, 0), "REF": (2, 0), "ZDR": (16, 0), "PHI": (4, 0), "RHO": (300, 0)}


def cut(w, scan, a, g, metres=5000.0):
    """The gates within 5 km as they came (velocity unfolded), small whole numbers, packed: enough to work the predictors out again."""
    na = w["naz"]
    ha = min(na // 2 - 1, int(np.ceil(metres / ((R0 + g * DR) * 2 * np.pi / na))))
    A, G = np.arange(a - ha, a + ha + 1) % na, slice(max(0, g - 20), min(NG, g + 21))
    out = []
    for f, (k, _) in SCALE.items():
        x = (w["raw"] if f == "raw" else scan[f])[A, G]
        out.append(np.where(np.isfinite(x), np.round(np.nan_to_num(x) * k), -32768).astype("<i2"))
    q = np.stack(out)
    return q.shape, zlib.compress(q.tobytes(), 1)
