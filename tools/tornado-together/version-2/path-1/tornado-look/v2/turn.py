"""
Rotation measured in the velocity itself, from the network's own input (two lowest tilts, 60 degrees × 60 km around a storm,
already unfolded). For each cell of the network's 8 × 15 map, at the gate with the strongest cyclonic turning:

  shear   change of the velocity across the beams (1/s ×1000), a line fitted over about 1.5 km
  vrot    half the difference of highest and lowest velocity on its two sides, within 3 km (m/s)
  jump    largest difference between neighboring beams within 1 km (m/s)
  cc      lowest correlation coefficient within 1 km (only a check: debris shows as low values)

Kept as shear, vrot, jump of the lowest tilt, the same of the second one, cc of the lowest: 7 × 8 × 15.
"""
import numpy as np

STEP = np.radians(0.5)
GATE = 0.25


def three(v):
    """Middle of three gates along the beam; of two if one is missing."""
    p = np.pad(v, ((0, 0), (1, 1)), constant_values=np.nan)
    a = np.stack([p[:, :-2], p[:, 1:-1], p[:, 2:]])
    n = np.isfinite(a).sum(0)
    z = np.where(np.isfinite(a), a, 0)
    s = z.sum(0)
    with np.errstate(invalid="ignore", divide="ignore"):
        out = np.where(n == 3, s - z.max(0) - z.min(0), s / n)
    return np.where(n >= 2, out, np.nan)


def slope(v, km):
    """Turning at each gate: fitted change of velocity across the beams, per second."""
    ok = np.isfinite(v)
    n = np.clip(np.round(0.75 / (km * STEP)), 1, 25).astype(int)
    i = np.arange(len(v), dtype=float)[:, None]
    z = np.where(ok, v, 0).astype(float)
    top = np.minimum(np.arange(len(v))[:, None] + n + 1, len(v))
    low = np.maximum(np.arange(len(v))[:, None] - n, 0)

    def around(a):
        c = np.concatenate([np.zeros((1, a.shape[1])), np.cumsum(a, 0)])
        return np.take_along_axis(c, top, 0) - np.take_along_axis(c, low, 0)

    w, x, xx, y, xy = (around(a) for a in (ok * 1.0, ok * i, ok * i * i, z, z * i))
    d = w * xx - x * x
    with np.errstate(invalid="ignore", divide="ignore"):
        s = (w * xy - x * y) / d / (km * STEP * 1000)
    return np.where((w >= np.maximum(2, 0.7 * (2 * n + 1))) & (d > 0) & ok, s, np.nan)


def turning(x, range_m):
    """x: one storm's 14 × 120 × 240 in physical units."""
    km = np.maximum((range_m - 30000) / 1000 + (np.arange(240) + 0.5) * GATE, 0.5)
    out = np.full((7, 8, 15), np.nan, np.float32)
    for tilt in (0, 1):
        echo = np.nan_to_num(x[tilt], nan=-99) >= 5
        raw = np.where(echo, x[2 + tilt], np.nan)
        v = three(raw)
        s = slope(v, km)
        s[:, km < 5] = np.nan
        cells = np.where(np.isfinite(s), s, -np.inf).reshape(8, 15, 15, 16).transpose(0, 2, 1, 3).reshape(8, 15, -1)
        best = cells.argmax(2)
        for a in range(8):
            for b in range(15):
                z = cells[a, b, best[a, b]]
                if not z > 0:
                    continue
                i, j = a * 15 + best[a, b] // 16, b * 16 + best[a, b] % 16
                wide, by = max(int(round(3 / (km[j] * STEP))), 1), slice(max(j - 6, 0), j + 7)
                right, left = v[i : i + wide + 1, by], v[max(i - wide, 0) : i + 1, by]
                one = max(int(round(1 / (km[j] * STEP))), 1)
                box = v[max(i - one, 0) : i + one + 1, max(j - 4, 0) : j + 5]
                d = np.diff(box, axis=0)
                out[3 * tilt : 3 * tilt + 3, a, b] = z * 1000, (np.nanmax(right) - np.nanmin(left)) / 2, np.nanmax(d) if np.isfinite(d).any() else np.nan
                if not tilt:
                    c = x[6][max(i - one, 0) : i + one + 1, max(j - 4, 0) : j + 5]
                    out[6, a, b] = np.nanmin(c) if np.isfinite(c).any() else np.nan
    return out
