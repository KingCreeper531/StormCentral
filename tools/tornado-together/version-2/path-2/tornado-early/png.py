"""The PNG inside NOAA's grib files, fast: long stretches where nothing changes are filled eight bytes at a time."""
import struct

import numba as nb
import numpy as np
from zlib_ng import zlib_ng


@nb.njit(cache=True)
def _unfilter(q, h, w, bpp, o, words):
    """
    PNG's five filters. q: rows with their filter byte; o: rows without, plus one empty row on top and 8 empty bytes on
    the left; words: o eight bytes at a time.
    """
    s, m = w + 1, w // 8
    more = np.zeros(m + 1, np.uint64)
    r = more.view(np.uint8)
    repeat, low = (np.uint64(0x0101010101010101), np.uint64(0xFF)) if bpp == 1 else (np.uint64(0x0001000100010001), np.uint64(0xFFFF))
    for y in range(h):
        kind, a, b, A, B = q[y * s], o[y + 1], o[y], words[y + 1], words[y]
        r[:w] = q[y * s + 1 : (y + 1) * s]
        if kind == 0:
            a[8 : 8 + w] = r[:w]
            continue
        if kind == 2:
            for k in range(m):
                if more[k] == 0:
                    A[k + 1] = B[k + 1]
                else:
                    for x in range(8 * k, 8 * k + 8):
                        a[8 + x] = b[8 + x] + r[x]
            continue
        k = 0
        while 8 * k < w:
            # Nothing added, and the bytes to the left, above and above left all repeat: so does this stretch.
            p = A[k]
            if k and k < m and more[k] == 0 and p == (p & low) * repeat and (kind == 1 or B[k] == p):
                while k < m and more[k] == 0 and (kind == 1 or B[k + 1] == p):
                    A[k + 1] = p
                    k += 1
                if 8 * k >= w:
                    break
            for x in range(8 * k, min(w, 8 * k + 8)):
                left, up = np.int64(a[8 + x - bpp]), np.int64(b[8 + x])
                if kind == 1:
                    v = left
                elif kind == 3:
                    v = (left + up) >> 1
                else:
                    c = np.int64(b[8 + x - bpp])
                    d, e, f = abs(up - c), abs(left - c), abs(left + up - 2 * c)
                    v = left if d <= e and d <= f else up if e <= f else c
                a[8 + x] = (np.int64(r[x]) + v) & 255
            k += 1


def decode(p):
    """Bytes of a grey PNG → bytes per row (two a point when it has 16 bits, high one first), and bytes per point."""
    if p[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    i, z = 8, []
    while i < len(p):
        n, k = struct.unpack(">I4s", p[i : i + 8])
        if k == b"IHDR":
            w, h, bits, colour, _, _, laced = struct.unpack(">IIBBBBB", p[i + 8 : i + 21])
            if bits not in (8, 16) or colour or laced:
                raise ValueError("an unusual PNG")
        elif k == b"IDAT":
            z.append(p[i + 8 : i + 8 + n])
        i += 12 + n
    bpp = bits // 8
    q = np.frombuffer(zlib_ng.decompress(b"".join(z), 15, h * (1 + w * bpp)), np.uint8)
    if len(q) != h * (1 + w * bpp):
        raise ValueError("a cut-off PNG")
    if w * bpp % 8:
        raise ValueError("an unusual width")
    o = np.zeros((h + 1, w * bpp + 8), np.uint8)
    _unfilter(q, h, w * bpp, bpp, o, o.view(np.uint64))
    return o[1:, 8:], bpp
