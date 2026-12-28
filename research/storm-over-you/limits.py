"""The limits of PLAN.md, in its order (the simpler first). Each says of storms (rows with top, poh, vil, temp, zero, before) which stay storms. What isn't known stays."""
import numpy as np


def at_least(v, x):
    v = np.asarray(v, float)
    return np.isnan(v) | (v >= x)


TOP, VIL, TEMP, ZERO, OVER = (15, 18, 20, 22, 25), (5, 10, 15), (40, 45, 50, 55, 60), (4, 6, 8, 10), (5, 10, 15)
LIMITS = {}
for x in TOP:
    LIMITS[f"top {x}"] = lambda c, x=x: at_least(c.top, x)
LIMITS["hail chance"] = lambda c: at_least(c.poh, 0.5)
for x in VIL:
    LIMITS[f"liquid {x}"] = lambda c, x=x: at_least(c.vil, x)
for x in TOP:
    LIMITS[f"top {x} or hail chance"] = lambda c, x=x: at_least(c.top, x) | at_least(c.poh, 0.5)
for x in TOP:
    for y in VIL:
        LIMITS[f"top {x} or liquid {y}"] = lambda c, x=x, y=y: at_least(c.top, x) | at_least(c.vil, y)
RADAR_ONLY = list(LIMITS)
for y in TEMP:
    LIMITS[f"{y} F"] = lambda c, y=y: at_least(c.temp, y)
for y in ZERO:
    LIMITS[f"freezing level {y}"] = lambda c, y=y: at_least(c.zero, y)
for y in OVER:
    LIMITS[f"top {y} above freezing"] = lambda c, y=y: at_least(np.asarray(c.top, float) - np.asarray(c.zero, float), y)
for x in TOP:
    for y in TEMP:
        LIMITS[f"top {x} or {y} F"] = lambda c, x=x, y=y: at_least(c.top, x) | at_least(c.temp, y)
for y in TEMP:
    LIMITS[f"hail chance or {y} F"] = lambda c, y=y: at_least(c.poh, 0.5) | at_least(c.temp, y)
for x in TOP:
    for y in ZERO:
        LIMITS[f"top {x} or freezing level {y}"] = lambda c, x=x, y=y: at_least(c.top, x) | at_least(c.zero, y)
for n in list(LIMITS):
    LIMITS[f"{n}, or lightning before"] = lambda c, g=LIMITS[n]: g(c) | np.asarray(c.before, bool)


def never_touched(c):
    """Rotation, hail, or an official storm warning over it: always a storm."""
    return (c.tvs > 0) | (c.meso.fillna(0) >= 5) | (c.hail.fillna(0) >= 0.5) | (c.posh.fillna(0) >= 30) | c.warned.astype(bool)
