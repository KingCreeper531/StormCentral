"""python test_unfold.py <a .fold file>: an invented vortex in real beams, with a fold put in wrongly at its inbound side, and once left right."""
import json
import os
import struct
import sys
import tempfile

import numpy as np

import unfold_count as U

b = open(sys.argv[1], "rb").read()
n = struct.unpack("<I", b[:4])[0]
h = json.loads(b[4 : 4 + n])
km, az = h["first"] + np.arange(h["gates"]) * h["gate"], np.radians(np.arange(h["radials"]) * 0.5)
vn = np.array(h["nyquist"])[:, None]
j0, i0 = 200, 300  # 52 km away
x, y = (az[:, None] - az[i0]) * km, km[None] - km[j0]
r = np.hypot(x, y)
for top in (40.0, 20.0):
    v = 5 + top * np.where(r < 1.5, r / 1.5, 1.5 / np.maximum(r, 0.1)) * x / np.maximum(r, 0.1)
    k = np.round(v / (2 * vn))
    raw = v - 2 * k * vn
    patch = (r < 3) & (x < -0.4)
    old = k + patch  # a whole fold too high on the inbound side
    z = np.full(v.shape, 45 + 33, np.uint8)
    f = tempfile.mktemp()
    with open(f, "wb") as o:
        o.write(b[: 4 + n] + b"".join(a.tobytes() for a in ((raw * 100).round().astype("<i2"), (v * 100).round().astype("<i2"), z, old.astype("i1"), k.astype("i1"), k.astype("i1"))))
    q = U.scan(f)
    os.remove(f)
    s = max(q["rot"], key=lambda e: e[0])
    print(f"{top:.0f} m/s: {len(q['rot'])} rotation, half difference {s[0]:.0f} m/s at {s[1]:.0f} km, shear {s[2]:.4f}; shear against the guide's {np.round(s[3], 2)}; wrong gates {q['wrong']} (put in {int(patch.sum())}); steps guide {s[5]}, ways {s[6]}")
    assert len(q["rot"]) == 1 and abs(s[0] - top) < 6 and q["wrong"] == [int(patch.sum()), 0, 0] and abs(s[3][0] - 1) > 0.2 and s[3][1] == s[3][2] == 1 and s[6][0] > s[5] and not any(q["false"][1:])
print("fine")
