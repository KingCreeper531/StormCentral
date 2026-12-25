"""
The lowest scans of a raw NEXRAD volume (Level II), for the rebuild of TORP's published recipe.

lowest(url) reads only as much of the file as it needs and gives a list of scans, each a dict:
  t0, t1        first and last ray of the Doppler cut (epoch s)
  start         first ray of the cut that REF and the dual-pol fields come from
  lat, lon, el  the radar, the angle
  nyq           Nyquist velocity per ray (m/s)
  VEL SW REF ZDR PHI RHO   naz x NG float32, NaN where nothing is; ray i is centred on (i + 0.5) * 360 / naz degrees, gate j on R0 + j * 250 m
Files: "AR2V…" with bzip2 records (since 2016), and the older ones of the archive, gzip over plain messages.
"""
import bz2
import struct
import threading
import time
import zlib

import numpy as np
import requests
from numba import njit

BASE = "https://unidata-nexrad-level2.s3.amazonaws.com"
R0, DR, NG = 2125.0, 250.0, 680  # to 172 km
FIELDS = ("REF", "VEL", "SW ", "ZDR", "PHI", "RHO")
FIRST, MORE = 3_000_000, 1_500_000
_local = threading.local()


def get(url, headers=None, tries=6):
    if not hasattr(_local, "s"):
        _local.s = requests.Session()
    for k in range(tries):
        try:
            r = _local.s.get(url, headers=headers, timeout=60)
            if r.status_code in (200, 206):
                return r
            if r.status_code in (403, 404, 416):
                return None
        except requests.RequestException:
            pass
        time.sleep(1.5 * (k + 1))
    raise RuntimeError(f"gave up on {url}")


class Stream:
    """The file's plain messages, unpacked piece by piece."""

    def __init__(self, first):
        self.gz = zlib.decompressobj(31) if first[:2] == b"\x1f\x8b" else None
        self.raw = b""  # bytes of the volume file, after gzip
        self.pos = 24
        self.bz = None
        self.records = []  # plain message streams
        self.feed(first)

    def feed(self, b):
        # Old files can be several gzip members one after the other.
        while self.gz is not None and b:
            self.raw += self.gz.decompress(b)
            b = self.gz.unused_data
            if b:
                self.gz = zlib.decompressobj(31)
        if self.gz is None:
            self.raw += b
        if self.bz is None and len(self.raw) >= 34:
            self.bz = self.raw[28:30] == b"BZ"
        if self.bz:
            while self.pos + 4 <= len(self.raw):
                n = abs(struct.unpack(">i", self.raw[self.pos : self.pos + 4])[0])
                if not n or self.pos + 4 + n > len(self.raw):
                    break
                try:
                    self.records.append(bz2.decompress(self.raw[self.pos + 4 : self.pos + 4 + n]))
                except (OSError, ValueError):
                    pass
                self.pos += 4 + n
        elif self.bz is False:
            self.records = [self.raw[24:]]


@njit(cache=True)
def _u16(b, p):
    return (int(b[p]) << 8) | int(b[p + 1])


@njit(cache=True)
def _u32(b, p):
    return (int(b[p]) << 24) | (int(b[p + 1]) << 16) | (int(b[p + 2]) << 8) | int(b[p + 3])


@njit(cache=True)
def _find(b, out):
    """Where each radial (message 31) begins: offset of its data header. Gives count and where whole messages end."""
    p, n, end = 0, 0, len(b)
    while p + 28 <= end:
        size, kind = _u16(b, p + 12), b[p + 15]
        if kind == 31:
            if p + 12 + 2 * size > end:
                break
            if n < len(out):
                out[n] = p + 28
                n += 1
            p += 12 + 2 * size
        else:
            p += 2432
    return n, p


def radials(records):
    """All radials so far: list of (record, offset, cut number, azimuth, elevation, time, status, half-degree)."""
    out = []
    for k, r in enumerate(records):
        b = np.frombuffer(r, np.uint8)
        at = np.zeros(20000, np.int64)
        n, _ = _find(b, at)
        for o in at[:n]:
            o = int(o)
            ms, day = struct.unpack_from(">IH", r, o + 4)
            az, = struct.unpack_from(">f", r, o + 12)
            res, status, cut = r[o + 20], r[o + 21], r[o + 22]
            el, = struct.unpack_from(">f", r, o + 24)
            nb = struct.unpack_from(">H", r, o + 30)[0]
            if not (0 <= az < 361 and nb <= 12):
                continue
            blocks = {}
            for q in struct.unpack_from(f">{nb}I", r, o + 32):
                q += o
                if q + 4 <= len(r):
                    blocks[r[q + 1 : q + 4]] = q
            out.append((k, blocks, cut, az % 360, el, (day - 1) * 86400 + ms / 1000, status, res == 1))
    return out


@njit(cache=True)
def _fill(b, p, ng, ws, scale, offset, first, step, row, n_out):
    for j in range(n_out):
        i = int(round((R0 + j * DR - first) / step))
        if i < 0 or i >= ng:
            continue
        v = b[p + i] if ws == 8 else _u16(b, p + 2 * i)
        if v > 1:
            row[j] = (v - offset) / scale


def grid(records, rays, name, naz):
    """One field of one cut on the even grid: every ray of the grid takes the measured ray nearest to its middle, at most a ray away."""
    key = name.encode()
    use = [r for r in rays if key in r[1]]
    out = np.full((naz, NG), np.nan, np.float32)
    if len(use) < 0.5 * min(naz, 360):
        return out, None
    az = np.array([r[3] for r in use])
    order = np.argsort(az, kind="stable")
    az = az[order]
    mid = (np.arange(naz) + 0.5) * 360 / naz
    i = np.searchsorted(az, mid)
    a, b = (i - 1) % len(az), i % len(az)
    da, db = np.abs((az[a] - mid + 180) % 360 - 180), np.abs((az[b] - mid + 180) % 360 - 180)
    pick, dist = np.where(da <= db, a, b), np.minimum(da, db)
    wide = 0.5 if use[0][7] else 1.0
    from_ray = np.full(naz, -1)
    for k in range(naz):
        if dist[k] > 0.8 * wide:
            continue
        r = use[order[pick[k]]]
        rec, q = records[r[0]], r[1][key]
        ng, first, step = struct.unpack_from(">HHH", rec, q + 8)
        ws, scale, offset = rec[q + 19], *struct.unpack_from(">ff", rec, q + 20)
        if not scale or not step or q + 28 + ng * ws // 8 > len(rec):
            continue
        _fill(np.frombuffer(rec, np.uint8), q + 28, ng, ws, scale, offset, float(first), float(step), out[k], NG)
        from_ray[k] = order[pick[k]]
    return out, (use, from_ray)


def scans_of(records, whole, highest=0.75):
    """The finished lowest scans in the messages so far. `whole`: the file has no more."""
    cuts = {}
    for r in radials(records):
        cuts.setdefault(r[2], []).append(r)
    order = sorted(cuts)
    out, ref = [], None
    for n, c in enumerate(order):
        rays = cuts[c]
        el = float(np.median([r[4] for r in rays]))
        done = n + 1 < len(order) or whole or rays[-1][6] in (2, 4)
        if el > highest or el < -0.5:
            ref = None
            continue
        if not done:
            break
        has = set().union(*(r[1].keys() for r in rays[: len(rays) // 2 + 1 : 40]))
        if b"RHO" in has:
            ref = rays
        if b"VEL" not in has or (ref is rays and n + 1 < len(order) and _doppler_twin(cuts, order[n + 1], el)):
            continue
        # A Doppler cut. Its reflectivity and dual-pol fields come from the surveillance cut just before it, or from itself.
        base = ref if ref is not None else rays
        naz = 720 if rays[0][7] else 360
        s = {"el": el, "t0": rays[0][5], "t1": max(r[5] for r in rays), "start": base[0][5], "cut": c, "naz": naz, "nrays": len(rays)}
        s["VEL"], how = grid(records, rays, "VEL", naz)
        if how is None:
            continue
        use, ray = how
        nyq = np.full(naz, np.nan, np.float32)
        for r in use[:1]:
            if b"VOL" in r[1]:
                s["lat"], s["lon"] = struct.unpack_from(">ff", records[r[0]], r[1][b"VOL"] + 8)
        for k in range(naz):
            if ray[k] >= 0 and b"RAD" in use[ray[k]][1]:
                r = use[ray[k]]
                nyq[k] = struct.unpack_from(">h", records[r[0]], r[1][b"RAD"] + 16)[0] / 100
        s["nyq"] = nyq
        s["SW"], _ = grid(records, rays, "SW ", naz)
        for f in ("REF", "ZDR", "PHI", "RHO"):
            s[f], how = grid(records, base, f, naz)
            if how is None and f == "REF" and base is not rays:
                s[f], _ = grid(records, rays, f, naz)
        out.append(s)
        ref = None
    return out


def _doppler_twin(cuts, c, el):
    """Is the next cut the Doppler half of the same angle?"""
    rays = cuts[c]
    return abs(float(np.median([r[4] for r in rays])) - el) < 0.2 and any(b"VEL" in r[1] and b"RHO" not in r[1] for r in rays[:3])


def lowest(key, every=False):
    """The first lowest scan of a volume, or with every=True all of them (then the whole file is read). (scans, bytes read)"""
    url = f"{BASE}/{key}"
    if every:
        r = get(url)
        if r is None:
            return [], 0
        s = Stream(r.content)
        return scans_of(s.records, True), len(r.content)
    r = get(url, {"Range": f"bytes=0-{FIRST - 1}"})
    if r is None:
        return [], 0
    size, s = len(r.content), Stream(r.content)
    whole = size < FIRST
    while True:
        got = scans_of(s.records, whole)
        if got or whole or size > 40_000_000:
            return got[:1], size
        r = get(url, {"Range": f"bytes={size}-{size + MORE - 1}"})
        if r is None or not r.content:
            whole = True
            continue
        whole = len(r.content) < MORE
        size += len(r.content)
        s.feed(r.content)
