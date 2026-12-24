"""
Reads NEXRAD Level 2 volumes around one place only: records of the file that don't look that way aren't even unpacked.
A volume becomes a list of cuts; each cut has its radials near the place, as numbers (NaN: nothing there).
"""
import bz2
import struct
import warnings

import bottleneck as bn
import numpy as np
from skimage.restoration import unwrap_phase

import radar

RE = 6371.0 * 4 / 3


def height(range_km, elev):
    """Middle of the beam above the radar, km."""
    return np.sqrt(range_km**2 + RE**2 + 2 * range_km * RE * np.sin(np.radians(elev))) - RE


def records(buf):
    pos, out = 24, []
    while pos + 4 <= len(buf):
        n = abs(struct.unpack(">i", buf[pos : pos + 4])[0])
        if not n or pos + 4 + n > len(buf):
            break
        out.append((pos + 4, n))
        pos += 4 + n
    return out


def radials(raw):
    """The message 31 radials in one unpacked record."""
    out, pos = [], 0
    while pos + 28 <= len(raw):
        size, _, kind = struct.unpack(">HBB", raw[pos + 12 : pos + 16])
        if kind == 31:
            out.append(raw[pos + 28 : pos + 12 + size * 2])
            pos += 12 + size * 2
        else:
            pos += 2432
    return out


def head(b):
    ms, day, _, az = struct.unpack(">IHHf", b[4:16])
    res, status, cut = b[20], b[21], b[22]
    el = struct.unpack(">f", b[24:28])[0]
    return dict(t=(day - 1) * 86400 + ms / 1000, az=az, res=res, status=status, cut=cut, el=el)


def moments(b, want):
    n = struct.unpack(">H", b[30:32])[0]
    out, nyq = {}, np.nan
    for p in struct.unpack(f">{n}I", b[32 : 32 + 4 * n]):
        name = b[p + 1 : p + 4].decode("latin1").strip()
        if name == "RAD":
            nyq = struct.unpack(">h", b[p + 16 : p + 18])[0] / 100
        elif name in want:
            gates, first, step = struct.unpack(">HHH", b[p + 8 : p + 14])
            bits = b[p + 19]
            scale, offset = struct.unpack(">ff", b[p + 20 : p + 28])
            raw = np.frombuffer(b, ">u2" if bits == 16 else "u1", gates, p + 28)
            out[name] = (raw, first / 1000, step / 1000, scale, offset)
    return out, nyq


def volume(buf, az0, half, want=("REF", "VEL", "ZDR", "RHO", "PHI"), top=99):
    """Cuts with the radials within `half` degrees of az0. top: highest elevation wanted."""
    rec = records(buf)
    off = lambda a: abs((a - az0 + 180) % 360 - 180)
    out, i = {}, 0
    if not rec:  # unpacked messages one after the other (inside the gzip shell of older files)
        for b in radials(buf[24:]):
            g = head(b)
            if g["el"] <= top and off(g["az"]) <= half:
                try:
                    m, nyq = moments(b, want)
                except (ValueError, struct.error):  # the last one of a part of a file
                    continue
                out.setdefault(g["cut"], []).append((g, m, nyq))
    # The first record holds no radials. After it a cut is 6 records of 120 radials (half a degree) or 3 (one degree).
    while i < len(rec):
        r = _unpack(buf, rec[i])
        rs = radials(r) if r else []
        if not rs:
            i += 1
            continue
        h = head(rs[0])
        step = 0.5 if h["res"] == 1 else 1.0
        span = len(rs) * step
        whole = h["status"] in (0, 3, 5) and len(rs) == 120
        k = int(round(360 / span)) if whole else 1
        if h["el"] > top:
            i += k
            continue
        for j in range(k):
            if i + j >= len(rec):
                break
            a = h["az"] + j * span
            if j and whole:
                # Does this record look at the place? With 5 degrees to spare for a cut that turned unevenly.
                mid = a + span / 2
                if off(mid) > span / 2 + half + 5:
                    continue
                r = _unpack(buf, rec[i + j])
                rs = radials(r) if r else []
                if rs and head(rs[0])["cut"] != h["cut"]:
                    k = j  # the cut was shorter than expected: go on from here
                    break
            for b in rs:
                g = head(b)
                if off(g["az"]) <= half:
                    m, nyq = moments(b, want)
                    out.setdefault(g["cut"], []).append((g, m, nyq))
        i += max(k, 1)
    return [c for c in (_cut(out[n], want) for n in sorted(out)) if c]


def _unpack(buf, at):
    try:
        return bz2.decompress(buf[at[0] : at[0] + at[1]])
    except (OSError, ValueError):
        return None


def _cut(rows, want):
    one = rows[0][0]["az"]
    rows = sorted(rows, key=lambda r: (r[0]["az"] - one + 180) % 360)
    az = np.array([r[0]["az"] for r in rows])
    keep = np.r_[True, np.diff((az - az[0] + 180) % 360) > 0.05]
    rows = [r for r, k in zip(rows, keep) if k]
    if len(rows) < 6:
        return None
    c = dict(az=np.array([r[0]["az"] for r in rows]), t=float(np.median([r[0]["t"] for r in rows])), el=float(np.median([r[0]["el"] for r in rows])), nyq=float(np.nanmedian([r[2] for r in rows])))
    for m in want:
        have = [r[1].get(m) for r in rows]
        first = next((h for h in have if h), None)
        if first is None:
            continue
        n = max(len(h[0]) for h in have if h)
        a = np.full((len(rows), n), np.nan, np.float32)
        for i, h in enumerate(have):
            if h:
                raw = h[0].astype(np.float32)
                v = (raw - h[4]) / h[3]
                v[raw <= 1] = np.nan
                a[i, : len(v)] = v
        c[m] = a
        if m == "VEL":  # 1: the echo is so far that the wind can't be told ("range folded")
            f = np.zeros((len(rows), n), bool)
            for i, h in enumerate(have):
                if h:
                    f[i, : len(h[0])] = h[0] == 1
            c["FOLD"] = f
        c[m + "_r"] = first[1] + first[2] * np.arange(n)
    return c


def fetch(key):
    r = radar.get(f"{radar.L2}/{key}")
    return None if r is None else plain(r.content)


def noisy(v, nyq):
    """Gates that don't agree with their neighbours along the beam (5 gates), folds aside. Along the beam only, so that a
    couplet, which lies across it, is never taken for noise."""
    z = np.where(np.isfinite(v), np.exp(1j * np.nan_to_num(v) * np.pi / nyq), 0)
    n = np.isfinite(v).astype(float)
    S = lambda a: sum(np.roll(a, k, 1) for k in range(-2, 3))
    c = S(n)
    return (c < 3) | (np.abs(S(z)) / np.maximum(c, 1) < 0.7)


def jumps(v, nyq, near):
    """Are the unfolded velocities near the rotation impossible: neighbours almost a whole fold apart, or two folds in all?"""
    a, b = np.abs(np.diff(v, axis=0)), np.abs(np.diff(v, axis=1))
    a, b = a[near[1:] & near[:-1]], b[near[:, 1:] & near[:, :-1]]
    big = 1.8 * nyq
    w = v[near & np.isfinite(v)]
    return bool(np.nansum(a > big) + np.nansum(b > big) >= 2 or (len(w) and np.ptp(w) > 4 * nyq))


def dealias(v, nyq):
    """
    Unfolds velocities by reliability-ordered phase unwrapping, without noisy gates; each separate patch is put nearest to the
    middle of the largest one, and single gates a fold away from the 5 x 5 around them are put back.
    """
    if nyq > 5:
        v = np.where(noisy(v, nyq), np.nan, v)
    ok = np.isfinite(v)
    if ok.sum() < 20 or not nyq > 5:
        return v
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        p = np.ma.masked_array(np.where(ok, v, 0) * np.pi / nyq, ~ok)
        u = np.asarray(unwrap_phase(p, rng=0).filled(np.nan)) * nyq / np.pi
    from scipy.ndimage import label

    lab, n = label(ok)
    out = np.full(v.shape, np.nan, np.float32)
    big = None
    order = np.argsort(-np.bincount(lab.ravel(), minlength=n + 1)[1:]) + 1 if n else []
    for k in order:
        m = lab == k
        ref = 0.0 if big is None else big
        shift = np.round((np.median(u[m]) - ref) / (2 * nyq)) * 2 * nyq
        out[m] = u[m] - shift
        if big is None:
            big = float(np.median(out[m]))
    for _ in range(2):
        a = np.stack([np.roll(np.roll(out, i, 0), j, 1) for i in (-2, -1, 0, 1, 2) for j in (-2, -1, 0, 1, 2)])
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            k = np.round((out - bn.nanmedian(a, 0)) / (2 * nyq))
        out = out - np.nan_to_num(k) * 2 * nyq
    return out.astype(np.float32)


def plain(buf):
    """The file without its gzip shell, if it has one (2016 and before); works on the beginning of a file too."""
    if buf[:2] != b"\x1f\x8b":
        return buf
    import zlib

    try:
        return zlib.decompressobj(31).decompress(buf)
    except zlib.error:
        return b""
