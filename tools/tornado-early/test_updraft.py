"""The column's area on made-up grids:  python test_updraft.py"""
import numpy as np

import updraft as U

IS = np.append(np.arange(0, 100, 0.1) - 20, [-99, -999]).astype(np.float32)  # what the whole numbers mean


def area(z, r, lat, lon):
    n = lambda a: np.where(a < -900, 1001, np.where(a < -90, 1000, np.rint((a + 20) * 10))).astype(np.uint16)
    return U.area(n(z), IS, n(r), IS, lat, lon)

LAT, LON = 38.0, -97.0
gy, gx = np.mgrid[0:3500, 0:7000]
km = np.hypot((gy + 0.5 - (55 - LAT) * 100) * 1.11195, (gx + 0.5 - (LON + 130) * 100) * 1.11195 * np.cos(np.radians(LAT)))


def grids(radius, up=2.0, off=0.0, ref=35.0):
    r, z = np.full(km.shape, -99.0, np.float32), np.full(km.shape, -99.0, np.float32)
    r[km < 14], z[km < 14] = ref, off
    z[km < radius] = off + up
    return z, r


for radius in (2, 4):
    a = area(*grids(radius), LAT, LON)
    assert abs(a / (np.pi * radius**2) - 1) < 0.12, (radius, a)
assert area(*grids(4, off=-0.7), LAT, LON) == area(*grids(4), LAT, LON)  # a radar that reads low changes nothing
assert area(*grids(4, up=0.9), LAT, LON) == 0
assert area(*grids(4, ref=22.0), LAT, LON) == 0  # too little rain for a column
assert area(*(np.full(km.shape, -99.0, np.float32),) * 2, LAT, LON) == 0  # seen, and nothing there
assert np.isnan(area(*(np.full(km.shape, -999.0, np.float32),) * 2, LAT, LON))  # not seen
z, r = grids(4)
assert np.isnan(area(np.full(km.shape, -99.0, np.float32), r, LAT, LON))  # rain without ZDR
z, r = grids(2)
assert area(z, r, LAT + 0.12, LON) == 0  # 13 km away
print("good")
