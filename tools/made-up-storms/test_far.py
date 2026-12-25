"""python test_far.py    far.py on invented storms whose wind is known."""
import numpy as np

import far as F
from turn import slope, three


def storm(r0, core, speed, az=40.0, sign=1, top=99.0, dbz=45.0):
    """A radar at the origin, a storm at r0 km: a vortex (Rankine; cyclonic for sign 1) in even rain up to `top` km."""
    v = F.Volume.__new__(F.Volume)
    v.az, v.r0, v.half, v.lo = az, r0, min(np.degrees(np.arcsin(min(F.REACH / r0, 0.95))) + 3, 80), max(r0 - F.REACH - 3, 1)
    v.n, v.m, v.tilts = int(v.half * 4), int((r0 + F.REACH + 3 - v.lo) / F.GATE), []
    ray, g = np.radians(az - v.half + (np.arange(v.n) + 0.5) * 0.5), v.lo + (np.arange(v.m) + 0.5) * F.GATE
    e, n = g * np.sin(ray)[:, None], g * np.cos(ray)[:, None]
    x, y = e - r0 * np.sin(np.radians(az)), n - r0 * np.cos(np.radians(az))
    d = np.maximum(np.hypot(x, y), 1e-6)
    s = sign * speed * np.where(d < core, d / core, core / d)
    radial = (-y / d * s) * np.sin(ray)[:, None] + (x / d * s) * np.cos(ray)[:, None]
    for el in (0.5, 0.9, 1.3, 1.8, 2.4, 3.1, 4.0, 5.1, 6.4):
        there = F.L.height(g, el) <= top
        full = lambda a: np.where(there, a, np.nan).astype(np.float32) * np.ones((v.n, v.m), np.float32)
        v.tilts.append(dict(el=el, t=0.0, tv=0.0, end=0.0, REF=full(dbz), VEL=full(radial), RHO=full(0.98)))
    return v


def top_turning(view):
    z, v, _, _, g = view
    s = slope(three(np.where(np.nan_to_num(z, nan=-99) >= 5, v, np.nan)), g) * 1000
    return np.nanmax(s), np.nanmin(s)


class Still:
    normal = staticmethod(lambda a, b, size: np.zeros(size))


v = storm(50, 2.5, 25)
own, same = v.own(0), v.view(0, 50.0, 0, 0, Still)
a, b = F.square([own, v.own(1)], 40, 50, 10, 5), F.square([same, v.view(1, 50.0, 0, 0, Still)], 40, 50, 10, 5)
off = np.abs(a.astype(int) - b)[:, 10:-10, 10:-10]
assert np.percentile(off[1], 95) <= 3 and np.abs(top_turning(own)[0] - top_turning(same)[0]) < 1.5, (np.percentile(off[1], 95), top_turning(own), top_turning(same))
print("from the same distance: the same picture; strongest turning %.1f and %.1f" % (top_turning(own)[0], top_turning(same)[0]))

assert abs(top_turning(own)[0] - 10) < 1  # 25 m/s over 2.5 km, as the wind that was put in
# Solid rotation as wide as that hardly feels the wider beam; a core of 1.5 km does.
seen = [top_turning(storm(50, 1.5, 25).view(0, r, 0, 0, Still))[0] for r in (50.0, 80, 110, 140)]
assert all(p > q for p, q in zip(seen, seen[1:])), seen
print("weaker with distance (50, 80, 110, 140 km):", np.round(seen, 1))

# A wide circulation is hardly touched, a tight one is nearly gone.
wide, tight = ([top_turning(storm(50, c, 25).view(0, r, 0, 0, Still))[0] for r in (50.0, 140)] for c in (5.0, 1.0))
assert wide[1] / wide[0] > 0.7 > tight[1] / tight[0], (wide, tight)
print("kept at 140 km: core of 5 km %.2f, core of 1 km %.2f" % (wide[1] / wide[0], tight[1] / tight[0]))

p, n = top_turning(storm(50, 2.5, 25, sign=-1).view(0, 120.0, 0, 0, Still))
q, m = top_turning(v.view(0, 120.0, 0, 0, Still))
assert q > 2 * abs(m) and abs(n) > 2 * p
print("the direction of turning stays")

z = storm(50, 2.5, 25, top=1.0).view(0, 130.0, 0, 0, Still)[0]
assert np.isnan(z[:, 200:]).all()
print("a storm only 1 km high isn't seen from 130 km (the beam is %.1f km up)" % F.L.height(130, 0.5))
z = storm(50, 2.5, 25, dbz=-1.0).view(0, 130.0, 0, 0, Still)[0]
assert np.isnan(z[:, 160:]).all() and np.isfinite(storm(50, 2.5, 25, dbz=8.0).view(0, 130.0, 0, 0, Still)[0][:, 160:]).any()
print("echo of -1 dBZ is gone at 130 km, 8 dBZ isn't")
