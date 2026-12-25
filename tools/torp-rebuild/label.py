"""Which objects are tornadic, as the paper says it (section 3a3). Works on run.py's rows and the reports."""
import numpy as np
import pandas as pd

from reports import km

MIN, KM = 5, 20  # an automatic object is tornadic within this of a tornado's point
NEAR_HOUR, NEAR_KM = 3600, 100  # hail and wind reports this near to any tornado aren't used as "no tornado"


def near(t, lat, lon, p, minutes, dist):
    """Is there a point of `p` (t, lat, lon) within the time and distance? Sorted by time inside."""
    pt = p.t.to_numpy(float)
    o = np.argsort(pt)
    pt, pa, pl = pt[o], p.lat.to_numpy(float)[o], p.lon.to_numpy(float)[o]
    a, b = np.searchsorted(pt, t - 60 * minutes), np.searchsorted(pt, t + 60 * minutes, "right")
    out = np.zeros(len(t), bool)
    for i in np.nonzero(b > a)[0]:
        s = slice(a[i], b[i])
        m = np.abs(pa[s] - lat[i]) < dist / 111 + 0.01
        out[i] = m.any() and (km(lat[i], lon[i], pa[s][m], pl[s][m]) <= dist).any()
    return out


def label(rows, rep, pts):
    """Adds `y` (1 tornadic, 0 not, -1 not used), `src` ("auto" or "report") and `surveyed`."""
    t = ((rows.t0 + rows.t1) / 2).to_numpy(float)
    tor = pts[pts.kind == 0]
    lat, lon = rows.lat.to_numpy(float), rows.lon.to_numpy(float)
    auto = rows.kind.to_numpy() == 0
    y = near(t, lat, lon, tor, MIN, KM).astype(int)
    r = rep.set_index("id")
    k = rows.kind.where(~auto).map(r.kind)
    surveyed = rows.kind.where(~auto).map(r.surveyed).fillna(False).to_numpy(bool)
    y[k == 0] = 1
    other = (k > 0).to_numpy()
    y[other] = np.where(near(t[other], lat[other], lon[other], tor, NEAR_HOUR / 60, NEAR_KM), -1, 0)
    return rows.assign(y=y, src=np.where(auto, "auto", "report"), surveyed=surveyed, rkind=k.fillna(-1).astype(int))
