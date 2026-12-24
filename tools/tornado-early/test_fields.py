"""The fast decoder and the pooling against slow, plain ones, on real files:  python test_fields.py [day] [hour]"""
import datetime as dt
import gzip
import struct
import sys

import cv2
import imagecodecs
import numpy as np

import fields as F

day, hour = (sys.argv + ["2021-05-04", "18"][len(sys.argv) - 1 :])[1:3]
t = dt.datetime.fromisoformat(f"{day}T{int(hour):02d}:00+00:00").timestamp()
for f, x in next(F.Day(day).steps(t, t + 240))[1].items():
    raw = F.get(f"{F.BUCKET}/{x[2]}").content
    g = gzip.decompress(raw)
    i = 16
    while g[i + 4] != 7:
        i += struct.unpack(">I", g[i : i + 4])[0]
    plain = imagecodecs.png_decode(g[i + 5 : i + struct.unpack(">I", g[i : i + 4])[0]])
    n, bpp, v = F.grid(raw)
    fast = n if bpp == 1 else n[:, ::2].astype(np.uint16) * 256 + n[:, 1::2]
    assert (fast == plain).all(), f
    a = v[plain]
    if f in ("ll", "ml"):
        s, a = F.Shear(raw), np.clip(np.rint(a), -100, 100).astype(np.int16)
        four = lambda z: z.reshape(1750, 4, 3500, 4)
        assert (s.table[s.n] == a).all() and (s.hi == four(a).max((1, 3))).all() and (s.lo == four(a).min((1, 3))).all()
        b = four(cv2.boxFilter(a, -1, (5, 5), normalize=False, borderType=cv2.BORDER_CONSTANT)).max((1, 3))
        assert (s.sm == b).all(), f
    else:
        a = np.clip(np.rint(a * F.SCALE[f]), 0, 255)
        assert (F.coarse(raw, f) == a.reshape(1750, 2, 3500, 2).max((1, 3))).all(), f
    print(f, "same", x[2][-24:])
