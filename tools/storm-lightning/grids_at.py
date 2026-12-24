"""NOAA's lightning grids: NOAA's chance and the ground network's strokes at a time, and what of them lies within 10 km of places."""
import datetime as dt
import gzip
import io
import os
import struct
import sys

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "../storm-hail-wind"), os.path.join(HERE, "../tornado-early")]
import reports as R  # noqa: E402
from grids import BUCKET, get, listing  # noqa: E402

UTC, KM, NEAR = dt.timezone.utc, 111.195, 10.0
Image.MAX_IMAGE_PIXELS = None
CHANCE = {m: f"LightningProbabilityNext{m}minGrid_scale_1" for m in (30, 60)}
STROKES = "NLDN_CG_{:03d}min_AvgDensity_00.00"


def sparse(raw):
    """A grid → rows, columns and values of the cells that hold something (above 0)."""
    b, i, s = gzip.decompress(raw), 16, {}
    while b[i : i + 4] != b"7777":
        n = struct.unpack(">I", b[i : i + 4])[0]
        s[b[i + 4]] = b[i : i + n]
        i += n
    r, e, d = struct.unpack(">fHH", s[5][11:19])
    e, d = (-(x & 0x7FFF) if x & 0x8000 else x for x in (e, d))
    if s[5][19] == 0:  # no picture: every cell holds the same
        if r > 0:
            raise ValueError("full everywhere")
        return np.zeros(0, int), np.zeros(0, int), np.zeros(0)
    n = np.asarray(Image.open(io.BytesIO(s[7][5:])))
    if n.ndim == 3:  # 24 bits, packed as a colour
        n = n[..., 0].astype(np.int32) * 65536 + n[..., 1].astype(np.int32) * 256 + n[..., 2]
    if n.shape != (3500, 7000):
        raise ValueError(f"shape {n.shape}")
    y, x = np.nonzero(n > -r / 2.0**e)
    return y, x, (r + n[y, x] * 2.0**e) / 10.0**d


def where(y, x):
    return 54.995 - 0.01 * y, -129.995 + 0.01 * x


def flat(lat, lon):
    """km on a ball, as three numbers: straight distances, right to a metre at 10 km."""
    a, o = np.radians(lat), np.radians(lon)
    return 6371.0 * np.c_[np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)]


class Chances:
    """NOAA's chance grids of a day from 12 to 12 UTC, with the hour before."""

    def __init__(self, day, minutes):
        b, p = R.O.begins(day), CHANCE[minutes]
        f = [x for k in (0, 1) for x in listing(f"CONUS/{p}/{dt.datetime.fromtimestamp(b + 86400 * k, UTC):%Y%m%d}/") if b - 3600 <= x[0] < b + 86400]
        self.files = sorted((up, t, k) for t, up, k in f)

    def at(self, now, old=900):
        """The newest grid that was there half a minute before `now` → cells' places, %, its stamp; None if there is none of the last 15 minutes."""
        f = [x for x in self.files if x[0] <= now - 30 and x[1] >= now - old]
        if not f:
            return None
        _, t, k = max(f, key=lambda x: x[1])
        y, x, v = sparse(get(f"{BUCKET}/{k}").content)
        return *where(y, x), v, t


class Strokes:
    """The ground network's grids of a day from 12 to 12 UTC and the hours beside it."""

    def __init__(self, day, minutes):
        b, p = R.O.begins(day), STROKES.format(minutes)
        self.files = sorted(x for k in (0, 1) for x in listing(f"CONUS/{p}/{dt.datetime.fromtimestamp(b + 86400 * k, UTC):%Y%m%d}/") if b - 3600 <= x[0] < b + 93600)
        self.t = np.array([x[0] for x in self.files])

    def read(self, k):
        y, x, _ = sparse(get(f"{BUCKET}/{k}").content)
        return where(y, x)

    def upto(self, end):
        """Cells with strokes in the window that ends at `end` (names are off by some seconds) → places, or None without a file."""
        i = int(np.argmin(abs(self.t - end))) if len(self.t) else -1
        return self.read(self.files[i][2]) if i >= 0 and abs(self.t[i] - end) <= 90 else None

    def newest(self, now):
        """The newest grid that was there half a minute before `now`."""
        f = [x for x in self.files if x[1] <= now - 30 and x[0] >= now - 900]
        return self.read(f[-1][2]) if f else None


def places():
    """Every 0.1° in the 48 states: within 40 km of where people live (the middle of a census tract)."""
    la, lo, _ = R.people()
    k = (la > 24) & (la < 50) & (lo > -126) & (lo < -66)
    a, o = (g.ravel() for g in np.meshgrid(np.arange(24.55, 49.6, 0.1), np.arange(-124.95, -66, 0.1), indexing="ij"))
    d, _ = cKDTree(flat(la[k], lo[k])).query(flat(a, o))
    return a[d < 40], o[d < 40]


class Places:
    def __init__(self):
        self.lat, self.lon = places()
        self.xyz = flat(self.lat, self.lon)

    def near(self, lat, lon):
        """Which places have one of these within 10 km."""
        if not len(lat):
            return np.zeros(len(self.lat), bool)
        return cKDTree(flat(lat, lon)).query(self.xyz, distance_upper_bound=NEAR)[0] <= NEAR

    def highest(self, lat, lon, v):
        """The highest value within 10 km of each place, and the one at the place itself (0: none)."""
        top, own = np.zeros(len(self.lat)), np.zeros(len(self.lat))
        if len(v):
            tree = cKDTree(flat(lat, lon))
            for h in np.unique(v):  # from low to high: the last one that is near stays
                k = v >= h
                if k.sum() < len(v) or h == v.min():
                    tree = cKDTree(flat(lat[k], lon[k]))
                top[tree.query(self.xyz, distance_upper_bound=NEAR)[0] <= NEAR] = h
            d, i = cKDTree(flat(lat, lon)).query(self.xyz, distance_upper_bound=1.0)
            own[d < 0.8] = v[i[d < 0.8]]
        return top, own
