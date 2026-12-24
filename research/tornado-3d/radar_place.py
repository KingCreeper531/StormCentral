"""
How close does the ordinary weather radar put a REAL tornado to its surveyed path? Dodge City, Kansas, 24 May 2016, the
EF2 tornado of 17:22 to 17:36 CST (Storm Events), radar KDDC: the strongest side-by-side change of wind in the lowest
tilts, within 4 km of the path. Public domain data. Needs arm-pyart and the three volumes in the folder given.
"""
import glob, json, sys, warnings
import numpy as np
warnings.filterwarnings("ignore")
import pyart
from scipy.ndimage import uniform_filter1d

uniform = lambda a, k: uniform_filter1d(a, k, axis=1)

A, B = np.array([37.646, -100.0988]), np.array([37.6996, -100.0914])  # start 23:22, end 23:36 UTC

def one_file(f):
    out = []
    r = pyart.io.read_nexrad_archive(f)
    start = r.time["units"][-9:-1]
    s0 = sum(int(x) * k for x, k in zip(start.split(":"), (3600, 60, 1)))
    km = lambda p: np.array([(p[1] - r.longitude["data"][0]) * 111.2 * np.cos(np.radians(37.7)), (p[0] - r.latitude["data"][0]) * 111.2])
    a, b = km(A), km(B)
    for sw in [k for k in range(r.nsweeps) if r.fixed_angle['data'][k] <= 1 and np.ma.count(r.get_field(k, 'velocity')) > 1000]:
        el = r.fixed_angle["data"][sw]
        one = r.extract_sweeps([sw])
        v = pyart.correct.dealias_region_based(one, vel_field="velocity")["data"]
        sl = r.get_slice(sw)
        az, rg = np.radians(r.azimuth["data"][sl]), r.range["data"] / 1000
        t = s0 + r.time["data"][sl].mean()
        o = np.argsort(az); az, v = az[o], v[o]
        # Three rays and five gates either side of each place, so that one bad gate doesn't win.
        n = np.ma.filled(v, np.nan)
        near = rg < 40
        pad = np.stack([n[k:len(n) - 9 + k, near] for k in range(10)])
        side = lambda s: uniform(np.nan_to_num(s.sum(0) / 3, nan=0), 5)
        d = side(pad[5:8]) - side(pad[2:5])
        rg = rg[near]
        az = (az[4:-5] + az[5:-4]) / 2
        x, y = rg * np.sin(az[:, None]), rg * np.cos(az[:, None])
        P = np.stack([x - a[0], y - a[1]], -1)
        L = np.hypot(*(b - a)); u = (b - a) / L
        along, off = P @ u, P @ np.array([u[1], -u[0]])
        dist = np.hypot(off, along - np.clip(along, 0, L))
        w = np.ma.filled(d, -99).copy(); w[dist > 4] = -99
        i = np.unravel_index(w.argmax(), w.shape)
        frac = (t - (23 * 3600 + 22 * 60)) / (14 * 60)
        out.append(dict(utc=f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{int(t % 60):02d}", tilt=round(float(el), 1), change_ms=round(float(w[i]), 0), beside_path_m=round(float(off[i]) * 1000), along_minus_expected_m=round((float(along[i]) - frac * L) * 1000), km_from_radar=round(float(np.hypot(x[i], y[i])), 1)))
    return out


from multiprocessing import Pool
with Pool(3) as p:
    out = sum(p.map(one_file, sorted(glob.glob(sys.argv[1] + "/*.gz"))), [])
for o in out: print(o)
json.dump(dict(note="REAL tornado and radar, Dodge City KS 24 May 2016; minutes in the survey are only good to a minute or so", rows=out), open("results/radar-place.json", "w"), indent=1)
