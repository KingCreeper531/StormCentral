"""One lowest scan as a Level III file (N0G/N0U velocity, N0B reflectivity, N0C correlation, TV0/TZ0 of airport radars), and the rotation at places in it."""
import bz2
import struct

import numpy as np

GATE_KM = {99: 0.25, 154: 0.25, 153: 0.25, 161: 0.25, 94: 1.0, 180: 0.15, 182: 0.15}


def read(buf):
    """{ time, elevation, az (middle of each beam), gate_km, v: beams × gates (m/s or dBZ, NaN: nothing), folded: the same, True where the range is folded }"""
    # The text header in front ends after its second line.
    off = 0
    if buf[:4] == b"SDUS":
        off = buf.index(b"\r\r\n", buf.index(b"\r\r\n") + 3) + 3
    m = buf[off:]
    code = struct.unpack_from(">h", m, 0)[0]
    P = 18
    day, sec = struct.unpack_from(">HI", m, P + 22)
    thr = struct.unpack_from(">16H", m, P + 42)
    if struct.unpack_from(">h", m, P + 82)[0] == 1:
        m = m[: P + 102] + bz2.decompress(m[P + 102 :])
    p = struct.unpack_from(">I", m, P + 90)[0] * 2 + 16
    packet, first, gates, _, _, _, beams = struct.unpack_from(">Hhhhhhh", m, p)
    if packet != 16:
        raise ValueError(f"packet {packet}")
    p += 14
    raw, az, wide = np.zeros((beams, gates), np.uint8), np.zeros(beams), np.zeros(beams)
    for r in range(beams):
        n, a, w = struct.unpack_from(">hhh", m, p)
        az[r], wide[r] = a / 10, w / 10
        k = min(n, gates)
        raw[r, :k] = np.frombuffer(m, np.uint8, k, p + 6)
        p += 6 + n + (n & 1)
    low, step = struct.unpack(">h", struct.pack(">H", thr[0]))[0] / 10, thr[1] / 10
    v = np.where(raw >= 2, low + (raw.astype(np.float32) - 2) * step, np.nan).astype(np.float32)
    if code == 161:  # correlation: its numbers are given as floats
        scale, offset = struct.unpack_from(">ff", m, P + 42)
        v = np.where(raw >= 2, (raw.astype(np.float32) - offset) / scale, np.nan).astype(np.float32)
    o = np.argsort(az, kind="stable")
    return {"code": code, "time": (day - 1) * 86400 + sec, "elevation": struct.unpack_from(">h", m, P + 40)[0] / 10, "az": (az + wide / 2)[o] % 360, "gate_km": GATE_KM[code], "first": first, "v": v[o], "folded": (raw == 1)[o]}


def three(v):
    """Middle of three gates along the beam; of two if one is missing (as in tornado-look/v2/turn.py)."""
    p = np.pad(v, ((0, 0), (1, 1)), constant_values=np.nan)
    a = np.stack([p[:, :-2], p[:, 1:-1], p[:, 2:]])
    n = np.isfinite(a).sum(0)
    z = np.where(np.isfinite(a), a, 0)
    s = z.sum(0)
    hi, lo = np.where(np.isfinite(a), a, -np.inf).max(0), np.where(np.isfinite(a), a, np.inf).min(0)
    with np.errstate(invalid="ignore", divide="ignore"):
        out = np.where(n == 3, s - hi - lo, s / n)
    return np.where(n >= 2, out, np.nan)


def slope(v, km, step):
    """Turning at each gate (1/s): a line fitted to the velocity across the beams over about 1.5 km. `step`: beams' distance in radians."""
    ok = np.isfinite(v)
    n = np.clip(np.round(0.75 / (km * step)), 1, 25).astype(int)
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
        s = (w * xy - x * y) / d / (km * step * 1000)
    return np.where((w >= np.maximum(2, 0.7 * (2 * n + 1))) & (d > 0) & ok, s, np.nan)


NAMES = ("shear", "vrot", "jump", "off", "shear12", "vrot12", "anti", "antivrot", "folded", "seen")
NEAR, WIDE = 7.0, 12.0


def rotation(s, az, far):
    """
    Around a place (degrees from north, km): turning (1/s ×1000), rotation speed (m/s) and largest jump between beams (m/s) at the
    gate that turns most within 7 km, how far off it is; the first two within 12 km; the same two for the wrong direction within
    7 km; and the shares of folded gates and of gates with a velocity there.
    """
    out = np.full(len(NAMES), np.nan, np.float32)
    g, step = s["gate_km"], np.radians(360 / len(s["az"]))
    margin = WIDE + 4
    j0, j1 = max(int((far - margin) / g), int(3 / g)), min(int((far + margin) / g) + 1, s["v"].shape[1])
    if j1 - j0 < 10:
        return out
    half = min(np.degrees(margin / max(far, 1)), 170)
    da = (s["az"] - az + 180) % 360 - 180
    b = np.flatnonzero(abs(da) <= half)
    b = b[np.argsort(da[b])]
    if len(b) < 5 or np.diff(da[b]).max() > np.degrees(step) * 2.5:
        return out  # a gap in the scan
    km = (np.arange(j0, j1) + 0.5 + s["first"]) * g
    raw = s["v"][b, j0:j1]
    a = np.radians(da[b])[:, None]
    # Along and across the beam from the place.
    dist = np.hypot(km * np.cos(a) - far, km * np.sin(a))
    v = three(raw)
    sh = slope(v, km, step)
    here = dist <= NEAR
    out[8], out[9] = s["folded"][b, j0:j1][here].mean(), np.isfinite(raw)[here].mean()

    def at(sh, v, where):
        z = np.where(where & np.isfinite(sh), sh, -np.inf)
        k = z.argmax()
        i, j = np.unravel_index(k, z.shape)
        if not z[i, j] > 0:
            return (0.0, 0.0, 0.0, np.nan) if np.isfinite(sh[where]).any() else (np.nan,) * 4
        wide, w = max(int(round(3 / (km[j] * step))), 1), int(round(1.5 / g))
        by = slice(max(j - w, 0), j + w + 1)
        r, l = v[i : i + wide + 1, by], v[max(i - wide, 0) : i + 1, by]
        one, u = max(int(round(1 / (km[j] * step))), 1), int(round(1 / g))
        d = np.diff(v[max(i - one, 0) : i + one + 1, max(j - u, 0) : j + u + 1], axis=0)
        return z[i, j] * 1000, (np.nanmax(r) - np.nanmin(l)) / 2, np.nanmax(d) if np.isfinite(d).any() else np.nan, dist[i, j]

    out[0:4] = at(sh, v, here)
    out[4:6] = at(sh, v, dist <= WIDE)[:2]
    out[6:8] = at(-sh, -v, here)[:2]
    return out
