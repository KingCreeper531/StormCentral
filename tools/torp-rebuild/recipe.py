"""
Our rebuild of TORP's published recipe: from one lowest scan to objects with their predictors. RECIPE.md says where each step comes from.

  work = prepare(scan)                      unfolded velocity, 3 x 3 medians, azimuthal shear, the reflectivity mask
  objects(work)                             the automatic objects: [(ray, gate, shear, gates)]
  nearest_peak(work, lat, lon, km)          the strongest shear around a place, for reports
  predictors(work, ray, gate)               NAMES' values
"""
import numpy as np
from numba import njit

from level2 import DR, NG, R0

GRADIENTS = ("VEL", "SW", "REF", "ZDR", "PHI", "RHO")
STATS = ("min", "p25", "med", "p75", "max")
NAMES = [f"{f}_{k}_{s}" for f in GRADIENTS for k in ("val", "az", "ran", "tot") for s in STATS] + ["range_bin"]
RADIUS, SHEAR, LEAST, MERGE, FAR = 2500.0, 0.006, 4, 9000.0, 160_000.0

# TORP's own 62 of them (Table 2 of the paper; the table prints 63 rows with the range). az of VEL is AzShear, ran is DivShear, VEL_val is |V|.
TABLE2 = (
    "VEL_az_p25 VEL_az_max VEL_az_med VEL_az_min VEL_ran_p75 VEL_ran_max VEL_ran_med VEL_ran_min PHI_az_med PHI_ran_p25 PHI_ran_p75 PHI_ran_med PHI_ran_min "
    "PHI_tot_max PHI_tot_med PHI_tot_min PHI_val_max PHI_val_min range_bin REF_az_max REF_az_med REF_az_min REF_ran_med REF_ran_min REF_tot_max REF_tot_min REF_val_max REF_val_min "
    "RHO_az_p25 RHO_az_p75 RHO_az_med RHO_ran_med RHO_tot_max RHO_tot_min RHO_val_max RHO_val_med RHO_val_min SW_az_p25 SW_az_p75 SW_az_med SW_az_min SW_ran_p25 SW_ran_p75 SW_ran_med SW_ran_min SW_tot_min SW_val_max SW_val_min "
    "VEL_tot_p25 VEL_tot_min VEL_val_max VEL_val_med VEL_val_min ZDR_az_med ZDR_ran_p25 ZDR_ran_p75 ZDR_ran_med ZDR_ran_min ZDR_tot_min ZDR_val_max ZDR_val_med ZDR_val_min"
).split()


# ---- unfolding ----


@njit(cache=True)
def _root(up, i):
    while up[i] != i:
        up[i] = up[up[i]]
        i = up[i]
    return i


@njit(cache=True)
def _regions(v, vn):
    """Neighbouring gates under 0.4 Vn apart are one region."""
    na, ng = v.shape
    up = np.arange(na * ng)
    for a in range(na):
        b = (a + 1) % na
        for g in range(ng):
            x = v[a, g]
            if np.isnan(x):
                continue
            if g + 1 < ng and abs(v[a, g + 1] - x) < 0.4 * vn[a]:
                i, j = _root(up, a * ng + g), _root(up, a * ng + g + 1)
                if i != j:
                    up[max(i, j)] = min(i, j)
            if abs(v[b, g] - x) < 0.4 * vn[a]:
                i, j = _root(up, a * ng + g), _root(up, b * ng + g)
                if i != j:
                    up[max(i, j)] = min(i, j)
    lab = np.full((na, ng), -1, np.int64)
    ids = np.full(na * ng, -1, np.int64)
    n = 0
    for a in range(na):
        for g in range(ng):
            if np.isnan(v[a, g]):
                continue
            r = _root(up, a * ng + g)
            if ids[r] < 0:
                ids[r] = n
                n += 1
            lab[a, g] = ids[r]
    return lab, n


@njit(cache=True)
def _edges(v, vn, lab, reach):
    """Pairs of neighbouring gates of different regions, also across up to `reach` empty gates: (region, region, folds between them)."""
    na, ng = v.shape
    P, Q, D = [], [], []
    for a in range(na):
        b = (a + 1) % na
        for g in range(ng):
            p = lab[a, g]
            if p < 0:
                continue
            for k in range(1, reach + 2):
                if g + k >= ng:
                    break
                q = lab[a, g + k]
                if q >= 0:
                    if q != p:
                        P.append(p); Q.append(q); D.append((v[a, g + k] - v[a, g]) / (2 * vn[a]))
                    break
            for k in range(1, 3):
                c = (a + k) % na
                q = lab[c, g]
                if q >= 0:
                    if q != p:
                        P.append(p); Q.append(q); D.append((v[c, g] - v[a, g]) / (2 * vn[a]))
                    break
    return np.array(P), np.array(Q), np.array(D)


def _join(n, size, P, Q, D):
    """The folds of each region: rounds in which every group joins the neighbour it shares the longest border with."""
    fold, group = np.zeros(n, np.int64), np.arange(n)
    for _ in range(40):
        p, q = group[P], group[Q]
        d = D + fold[Q] - fold[P]
        keep = p != q
        if not keep.any():
            break
        P, Q, D, p, q, d = P[keep], Q[keep], D[keep], p[keep], q[keep], d[keep]
        swap = p > q
        p, q, d = np.where(swap, q, p), np.where(swap, p, q), np.where(swap, -d, d)
        key, inv, cnt = np.unique(p * n + q, return_inverse=True, return_counts=True)
        # The number of folds most of the border asks for.
        k = np.round(np.bincount(inv, d) / cnt).astype(np.int64)
        order = np.argsort(-cnt, kind="stable")
        fold, group, moved = _merge(n, key[order], k[order], fold, group, size)
        if not moved:
            break
    return fold, group


@njit(cache=True)
def _merge(n, key, k, fold, group, size):
    """One round, longest border first; a group takes part in at most one joining a round, so that borders are counted anew after it."""
    busy, to, by = np.zeros(n, np.bool_), np.arange(n), np.zeros(n, np.int64)
    big = np.zeros(n)
    for r in range(n):
        big[group[r]] += size[r]
    moved = 0
    for i in range(len(key)):
        p, q = key[i] // n, key[i] % n
        if busy[p] or busy[q]:
            continue
        busy[p] = busy[q] = True
        # q's folds are to be lowered by k to fit p.
        if big[p] >= big[q]:
            to[q], by[q] = p, -k[i]
        else:
            to[p], by[p] = q, k[i]
        moved += 1
    for r in range(n):
        g = group[r]
        fold[r] += by[g]
        group[r] = to[g]
    return fold, group, moved


def unfold(v, nyq):
    """The velocity plus whole folds: regions joined along their borders, then every group against the wind of the whole sweep."""
    vn = np.where(np.isfinite(nyq) & (nyq > 4), nyq, np.nanmedian(nyq) if np.isfinite(nyq).any() else 1e6).astype(np.float64)
    lab, n = _regions(v, vn)
    if not n:
        return v
    size = np.bincount(lab[lab >= 0], minlength=n).astype(np.float64)
    P, Q, D = _edges(v, vn, lab, 4)
    fold, group = _join(n, size, P, Q, D) if len(P) else (np.zeros(n, np.int64), np.arange(n))
    a, g = np.nonzero(lab >= 0)
    r = lab[a, g]
    u = v[a, g] + 2 * vn[a] * fold[r]
    big = np.bincount(group, size, minlength=n)
    # The wind: a cosine around the radar for each 20 km of range, from the groups as they are, a few times over.
    az, band = np.radians((a + 0.5) * 360 / v.shape[0]), np.minimum(((R0 + g * DR) // 20000).astype(int), 7)
    X = np.stack([np.cos(az), np.sin(az)], 1)
    gr = group[r]
    move = np.zeros(n, np.int64)
    for _ in range(4):
        w = u + 2 * vn[a] * move[gr]
        fit, had = np.zeros(len(u)), None
        for b in range(8):
            m = band == b
            use = m & (big[gr] > 200)
            if use.sum() < 500:
                if had is not None:
                    fit[m] = X[m] @ had
                continue
            c = np.linalg.solve(X[use].T @ X[use] + 1e-3 * use.sum() * np.eye(2), X[use].T @ w[use])
            speed = np.hypot(*c)
            had = c * min(1, 45 / max(speed, 1e-6))
            fit[m] = X[m] @ had
        off = np.bincount(gr, (w - fit) / (2 * vn[a]), minlength=n) / np.maximum(big, 1)
        step = -np.round(off).astype(np.int64)
        if not step.any():
            break
        move += step
    out = np.full(v.shape, np.nan, np.float32)
    out[a, g] = u + 2 * vn[a] * move[gr]
    return out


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
def shear(v, need):
    na, ng = v.shape
    out = np.full((na, ng), np.nan, np.float32)
    for a in range(na):
        for g in range(ng):
            if v[a, g] == v[a, g]:
                out[a, g] = slope(v, a, g, 2500.0, 750.0, need)[0]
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


def mask(ref, metres=1000.0):
    """Median-filtered reflectivity of 20 dBZ and more, despeckled twice, grown by a kilometre."""
    with np.errstate(invalid="ignore"):
        m = ref >= 20
    return _dilate(_despeckle(_despeckle(m, 4), 4), metres)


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
    w["raw"] = unfold(s["VEL"], s["nyq"])
    w["VEL"] = median3(w["raw"])
    w["need"], w["naz"] = need, s["naz"]
    w["shear"] = shear(w["VEL"], need)
    w["mask"] = mask(w["REF"])
    return w


def xy(w, a, g):
    r, t = R0 + np.asarray(g) * DR, np.radians((np.asarray(a) + 0.5) * 360 / w["naz"])
    return r * np.sin(t), r * np.cos(t)


def objects(w, thr=SHEAR, least=LEAST, merge=MERGE, far=FAR):
    """The strongest first; a weaker one within `merge` metres of a stronger one belongs to that one."""
    found = sorted(_objects(w["shear"], w["mask"], least, thr), key=lambda o: -o[2]) if np.isfinite(w["shear"]).any() else []
    out, at = [], []
    for o in found:
        if R0 + o[1] * DR > far:
            continue
        x, y = xy(w, o[0], o[1])
        if all((x - p) ** 2 + (y - q) ** 2 > merge**2 for p, q in at):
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
def _slopes(x, A, G, need):
    """Azimuthal slope with the wide kernel, range slope with the deep one, and the length of both together."""
    out = np.full((3, len(A)), np.nan)
    for i in range(len(A)):
        if x[A[i], G[i]] != x[A[i], G[i]]:
            continue
        s = slope(x, A[i], G[i], 2500.0, 750.0, need)[0]
        d = slope(x, A[i], G[i], 750.0, 1500.0, need)[1]
        out[0, i], out[1, i], out[2, i] = s, d, np.sqrt(s * s + d * d)
    return out


def predictors(w, a, g):
    A, G = _around(w["naz"], a, g)
    out = []
    for f in GRADIENTS:
        v = w[f][A, G]
        if f == "VEL":
            v = np.abs(v)
        for q in (v, *_slopes(w[f], A, G, w["need"])):
            q = q[np.isfinite(q)]
            out += list(np.percentile(q, (0, 25, 50, 75, 100))) if len(q) else [np.nan] * 5
    out.append(float((R0 + g * DR) // 20000))
    return np.array(out, np.float32)
