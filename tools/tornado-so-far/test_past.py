"""python test_past.py: the reader of reports, the debris reader on an artificial scan, and that no row knows the future."""
import numpy as np
import pandas as pd

import debris as D
import past as P
import reports as R

TEXT = """
134
NWUS53 KDVN 312101
LSRDVN

PRELIMINARY LOCAL STORM REPORT
NATIONAL WEATHER SERVICE QUAD CITIES IA IL
401 PM CDT FRI MAR 31 2023

..TIME...   ...EVENT...      ...CITY LOCATION...     ...LAT.LON...
..DATE...   ....MAG....      ..COUNTY LOCATION..ST.. ...SOURCE....
            ..REMARKS..

0357 PM     TORNADO          2 SSE LANCASTER         42.82N 90.69W
03/31/2023                   GRANT              WI   TRAINED SPOTTER

"""


def reader():
    (sent, off, office, p), = R.products(TEXT)
    m, = R.ROW.finditer(p)
    assert (sent, off, office) == (pd.Timestamp("2023-03-31T21:01Z").timestamp(), 5 * 3600, "KDVN")
    assert m[4].strip() == "TORNADO" and m[6] == "42.82" and m[9] == "31"


def scans():
    """A vortex 60 km east of the radar with a ball of low correlation and echo of 1.5 km around it."""
    def scan(beams, f):
        az, km = (np.arange(beams) + 0.5) * 360 / beams, (np.arange(600) + 0.5) * 0.25
        a = np.radians(az)[:, None]
        x, y = km * np.sin(a) - 60, km * np.cos(a)
        return {"az": az, "gate_km": 0.25, "first": 0, "v": f(x, y).astype(np.float32)}

    def wind(x, y):
        r = np.hypot(x, y)
        s = 30 * np.where(r < 1, r, 1 / np.maximum(r, 1e-6))  # m/s, turning to the left
        return s * -y / np.maximum(r, 1e-6)

    v, z = scan(720, wind), scan(720, lambda x, y: np.full(x.shape, 45.0))
    c = scan(360, lambda x, y: np.where(np.hypot(x, y) < 1.5, 0.6, 0.98))
    got = D.turning(v, 90, 60)
    assert 20 < got[0] < 32 and abs(got[3] - 60) < 1 and abs(got[2] - 90) < 1.5, got
    area, low = D.debris(z, c, got[2], got[3])
    assert 5 < area < 9 and abs(low - 0.6) < 0.01, (area, low)
    z["v"][:] = 10
    assert D.debris(z, c, got[2], got[3])[0] == 0
    assert D.turning({**v, "v": -v["v"]}, 90, 60)[0] < 12


def future():
    """Cutting the day off at a time doesn't change any row before it."""
    rng = np.random.default_rng(0)
    n = 400
    d = pd.DataFrame({"t": np.sort(rng.uniform(0, 20000, n)) + 1e9, "storm": rng.integers(0, 12, n), "lat": 35 + rng.normal(0, 0.5, n), "lon": -97 + rng.normal(0, 0.5, n), "east": 10.0, "north": 5.0, "first": rng.uniform(0, 0.5, n)})
    e = 1e9 + rng.uniform(0, 20000, 40)
    r = pd.DataFrame({"event": e, "sent": e + rng.exponential(3000, 40), "lat": 35 + rng.normal(0, 0.5, 40), "lon": -97 + rng.normal(0, 0.5, 40)})
    s = 1e9 + rng.uniform(0, 20000, 300)
    deb = pd.DataFrame({"storm": rng.integers(0, 12, 300), "start": s, "ready": s + 60, "area": rng.exponential(2, 300)})
    cut = 1e9 + 12000
    a = P.one(d, r, deb)
    b = P.one(d[d.t <= cut], r[r.sent + P.SENT_S <= cut], deb[deb.ready + P.CALC_S <= cut])
    pd.testing.assert_frame_equal(a.loc[b.index], b)
    assert (a.std() > 0).all()


assert P.peaks([0.02, 0.2, 0.3, 0.12, 0.3, 0.05]) == 2 and P.peaks([0.02, 0.05]) == 0 and P.peaks([0.2, 0.15, 0.2]) == 1
reader(), scans(), future()
print("fine")
