"""
What one radar volume shows of one storm: rotation at every tilt, and where heavy rain and big flat drops sit at the lowest.

Places are in km east and north of the radar. The rotation's middle is where the azimuthal shear (least squares over 2.5 km
across and 1 km along the beam) is highest near the expected place; its speed (vrot) is half the difference between the
fastest outbound within 4 km on one side and the fastest inbound on the other, on 3-gate medians.
"""
import warnings

import numpy as np
from numba import njit
from scipy.ndimage import label, median_filter

import level2 as L

warnings.filterwarnings("ignore", category=RuntimeWarning)
HALF_KM = 24  # radials this far to both sides of the place are read


@njit(cache=True)
def shear(v, az, rng, half_km=1.25, half_r=0.5):
    """Azimuthal shear, 1/s, by a plane fitted to the velocities around each gate."""
    n, m = v.shape
    out = np.full((n, m), np.nan)
    dr = rng[1] - rng[0]
    kr = max(1, int(round(half_r / dr)))
    daz = (az[-1] - az[0]) / (n - 1)
    for j in range(kr, m - kr):
        ka = max(1, int(round(half_km / (rng[j] * daz))))
        ka = min(ka, 14)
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
            # Normal equations for v = c + p x + q y.
            A, B, C = sxx - sx * sx / s0, syy - sy * sy / s0, sxy - sx * sy / s0
            D, E = sxv - sx * sv / s0, syv - sy * sv / s0
            det = A * B - C * C
            if det <= 1e-9:
                continue
            out[i, j] = (D * B - E * C) / det / 1000
    return out


class Cut:
    """A cut near the place, gates as km east and north."""

    def __init__(self, c, name, x0, y0):
        self.c, self.name = c, name
        r = c[name + "_r"]
        self.d = float(np.hypot(x0, y0))
        k = (r > max(self.d - HALF_KM, 1)) & (r < self.d + HALF_KM)
        self.k, self.r = k, r[k]
        az = c["az"]
        self.az = np.radians(az[0] + np.r_[0, np.cumsum((np.diff(az) + 180) % 360 - 180)])
        self.x, self.y = np.sin(self.az)[:, None] * self.r, np.cos(self.az)[:, None] * self.r
        self.v = c[name][:, k]

    def other(self, name):
        """Another field of the same radials on these gates."""
        r = self.c.get(name + "_r")
        if r is None:
            return np.full(self.v.shape, np.nan, np.float32)
        j = np.rint((self.r - r[0]) / (r[1] - r[0])).astype(int)
        ok = (j >= 0) & (j < self.c[name].shape[1])
        return np.where(ok, self.c[name][:, np.clip(j, 0, self.c[name].shape[1] - 1)], np.nan)


def rotation(c, x0, y0, reach, ax=None, ay=None):
    """The strongest cyclonic rotation within `reach` km of (x0, y0) in one cut."""
    if "VEL" not in c:
        return None
    q = Cut(c, "VEL", ax if ax is not None else x0, ay if ay is not None else y0)
    if min(q.v.shape) < 8 or np.isfinite(q.v).sum() < 60:
        return None
    ref = q.other("REF")
    v = np.where(np.nan_to_num(ref, nan=-99) >= 5, q.v, np.nan) if "REF" in c else q.v
    v = L.dealias(v, c["nyq"])
    s = shear(v.astype(float), q.az, q.r.astype(float))
    far = np.hypot(q.x - x0, q.y - y0)
    z = np.where(far <= reach, s, np.nan)
    if not np.isfinite(z).any():
        return None
    i, j = np.unravel_index(np.nanargmax(z), z.shape)
    if not z[i, j] > 0:
        return None
    # Middle: weighted by shear above half of the highest, within 2 km.
    near = (np.hypot(q.x - q.x[i, j], q.y - q.y[i, j]) <= 2) & (s >= z[i, j] / 2)
    w = np.where(near, s, 0)
    xc, yc = float((w * q.x).sum() / w.sum()), float((w * q.y).sum() / w.sum())
    if L.jumps(v, c["nyq"], np.hypot(q.x - xc, q.y - yc) <= 4):
        return None  # wrongly unfolded: missing, not rotation
    rc, ac = np.hypot(xc, yc), np.arctan2(xc, yc)
    across, along = ((q.az - ac + np.pi) % (2 * np.pi) - np.pi)[:, None] * q.r, np.broadcast_to(q.r - rc, v.shape)
    f = _three(v)
    box = (np.abs(along) <= 1.5) & np.isfinite(f)
    out, inn = box & (across > 0) & (across <= 4), box & (across < 0) & (across >= -4)
    vrot = wide = np.nan
    if out.sum() > 3 and inn.sum() > 3:
        a, b = np.where(out, f, -1e9), np.where(inn, f, 1e9)
        p, m = np.unravel_index(np.argmax(a), a.shape), np.unravel_index(np.argmin(b), b.shape)
        vrot = float(a[p] - b[m]) / 2
        wide = float(np.hypot(q.x[p] - q.x[m], q.y[p] - q.y[m]))
    strong = near & np.isfinite(s)
    area = float((far <= reach).sum() and (((s >= 0.006) & (np.hypot(q.x - xc, q.y - yc) <= 5)) * (q.r * (q.r[1] - q.r[0]) * np.median(np.diff(q.az)))).sum())
    return dict(el=c["el"], t=c["t"], x=xc, y=yc, h=float(L.height(rc, c["el"])), az=float(z[i, j]), vrot=vrot, wide=wide, area=area, n=int(strong.sum()), nyq=c["nyq"]), (q, v, s)


def _three(v):
    a = np.stack([np.roll(v, 1, 1), v, np.roll(v, -1, 1)])
    a[0, :, 0] = np.nan
    a[2, :, -1] = np.nan
    return np.where(np.isfinite(a).sum(0) >= 2, np.nanmedian(a, 0), np.nan)


@njit(cache=True)
def slope(p, n, dr):
    """Half the slope of the phase along the beam over 2n+1 gates: KDP in degrees per km."""
    a, m = p.shape
    out = np.full((a, m), np.nan)
    for i in range(a):
        for j in range(n, m - n):
            s0 = sx = sxx = sv = sxv = 0.0
            for b in range(-n, n + 1):
                w = p[i, j + b]
                if np.isnan(w):
                    continue
                s0 += 1; sx += b; sxx += b * b; sv += w; sxv += b * w
            if s0 < 1.2 * n:
                continue
            d = sxx - sx * sx / s0
            if d > 0:
                out[i, j] = (sxv - sx * sv / s0) / d / dr / 2
    return out


def rain(c, x0, y0):
    """Reflectivity, ZDR, KDP near the place at one cut (the long-pulse half of the lowest tilt)."""
    if "ZDR" not in c or "PHI" not in c or "REF" not in c:
        return None
    q = Cut(c, "ZDR", x0, y0)
    if min(q.v.shape) < 20:
        return None
    ref, rho, phi = q.other("REF"), q.other("RHO"), q.other("PHI")
    good = (rho >= 0.8) & (ref >= 20)
    p = np.where(good, phi, np.nan)
    # Folds at 360 degrees, against each radial's median.
    med = np.nanmedian(p, 1, keepdims=True)
    p = p - 360 * np.round((p - med) / 360)
    p = _five(p)
    dr = float(q.r[1] - q.r[0])
    kdp = slope(p.astype(float), int(round(1.5 / dr)), dr)
    zdr = np.where((rho >= 0.9) & (ref >= 20), _five(np.where(rho >= 0.9, q.v, np.nan)), np.nan)
    return q, ref, zdr, np.where((rho >= 0.9) & (ref >= 30), kdp, np.nan), rho


def _five(v):
    n = np.isfinite(v)
    a = np.stack([np.roll(v, k, 1) for k in range(-2, 3)])
    return np.where(n, np.nanmedian(a, 0), np.nan)


def arc_and_foot(r, x0, y0, u, v):
    """
    Where the highest ZDR and the highest KDP of the storm sit, from KDP to ZDR: distance and angle from the storm's motion
    (positive to the left). The storm: gates of 30 dBZ or more connected with the ones nearest to the place, within 20 km.
    Ranks within the storm instead of fixed limits, because radars differ in their ZDR by some tenths of a dB.
    """
    q, ref, zdr, kdp, rho = r
    far = np.hypot(q.x - x0, q.y - y0)
    lab, n = label((ref >= 30) & (far <= 20))
    out = dict(area30=0.0)
    if not n:
        return out
    near = np.where((lab > 0) & (far <= 6), lab, 0)
    if not near.any():
        return out
    k = np.bincount(near.ravel())[1:].argmax() + 1
    storm = lab == k
    cell = q.r * (q.r[1] - q.r[0]) * np.median(np.diff(q.az)) * np.ones(ref.shape)
    A = lambda m: float((cell * m).sum())
    out |= dict(area30=A(storm), area40=A(storm & (ref >= 40)), area50=A(storm & (ref >= 50)), top_ref=float(np.nanpercentile(np.where(storm, ref, np.nan), 98)))
    z, d = np.where(storm & (ref >= 30) & (ref <= 55), zdr, np.nan), np.where(storm & (ref >= 35), kdp, np.nan)
    if np.isfinite(z).sum() < 200 or np.isfinite(d).sum() < 200:
        return out
    za, da = np.nanpercentile(z, 90), np.nanpercentile(d, 90)
    zm, dm = np.where(z >= za, cell, 0), np.where(d >= da, cell, 0)
    zx, zy, dx, dy = ((w * p).sum() / w.sum() for w, p in ((zm, q.x), (zm, q.y), (dm, q.x), (dm, q.y)))
    ex, ey = zx - dx, zy - dy
    turn = np.degrees(np.arctan2(u * ey - v * ex, u * ex + v * ey))
    out |= dict(sep=float(np.hypot(ex, ey)), sep_turn=float(turn), zdr90=float(za), zdr50=float(np.nanmedian(z)), kdp90=float(da), kdp_area=A(storm & (kdp >= 1.5)), zdr_x=float(zx - x0), zdr_y=float(zy - y0), kdp_x=float(dx - x0), kdp_y=float(dy - y0))
    return out


def column(c, x0, y0, freezing):
    """Area of ZDR of 1 dB or more within 10 km in a cut that is 0.3 to 2 km above the freezing level there."""
    if "ZDR" not in c or "REF" not in c:
        return None
    h = float(L.height(np.hypot(x0, y0), c["el"]))
    if not freezing + 0.3 <= h <= freezing + 2:
        return None
    q = Cut(c, "ZDR", x0, y0)
    ref, rho = q.other("REF"), q.other("RHO")
    m = (_five(q.v) >= 1) & (ref >= 25) & (rho >= 0.8) & (np.hypot(q.x - x0, q.y - y0) <= 10)
    cell = q.r * (q.r[1] - q.r[0]) * np.median(np.diff(q.az)) * np.ones(ref.shape)
    return h, float((cell * m).sum())
