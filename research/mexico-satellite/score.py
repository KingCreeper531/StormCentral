"""Counts by the rules in RULES.md. Every count is kept per day, so that whole days can be drawn again."""
import bisect, collections, json, re
import numpy as np
from scipy.ndimage import distance_transform_edt, uniform_filter
import fetch, net

KM = np.array([4.44, 4.0])  # one cell, north to south and (at 25 degrees) west to east
D = fetch.D
FREQUENT = 5

def within(mask, km):
    return distance_transform_edt(~mask, sampling=KM) <= km if mask.any() else np.zeros(mask.shape, bool)

def often(flash):
    """Where the satellite saw 5 flashes or more in 10 minutes within some 10 km: a storm whatever else says."""
    n = np.rint(uniform_filter(flash.astype(np.float32), 5, mode="constant") * 25)
    return (n >= FREQUENT) & within(flash > 0, 4)

def border(lat, lon):
    """Within 300 km of Mexico, on the US side: the border as a line of points."""
    pts = [(32.5, -117.1), (32.7, -114.8), (31.3, -111.1), (31.3, -108.2), (31.8, -106.5), (29.6, -104.4), (29.0, -103.2), (29.8, -102.4), (29.4, -101.0), (27.5, -99.5), (26.0, -97.2)]
    line = [(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8) for a, b in zip(pts, pts[1:]) for k in range(9)]
    return net.near(np.degrees(np.radians(np.array(line))), 300)

def against_radar(shown, r, seen, dbz, km=10):
    """found, there, false, shown: cells. What stands within 10 km of the edge of what is seen is looked for on both sides."""
    true = (r >= dbz) & (r < 255); ok = seen & (r < 255); s = shown & (r < 255)
    a = true & ok; b = shown & ok
    return np.array([(a & within(s, km)).sum(), a.sum(), (b & ~within(true, km)).sum(), b.sum()], float)

class Airports:
    def __init__(self, path):
        d = json.load(open(path)); self.at = d["at"]; self.by = collections.defaultdict(list)
        for s, t, w in d["rows"]: self.by[s].append((D.datetime.strptime(t, "%Y-%m-%d %H:%M"), w))
        for v in self.by.values(): v.sort()
    def moment(self, t):
        """(airport, row, column, thunder or heavy rain, any rain, thunder, wet or stormy within half an hour) for each with a report within 10 minutes."""
        for s, v in self.by.items():
            la, lo, el = self.at[s]; v = v[bisect.bisect_left(v, (t - 30 * fetch.MIN, "")):bisect.bisect_right(v, (t + 30 * fetch.MIN, "~"))]
            near = [(abs(x[0] - t), x[1]) for x in v if abs(x[0] - t) <= 10 * fetch.MIN]
            if not near: continue
            w = min(near)[1].split(); hour = [x[1] for x in v]
            ts = any("TS" in x and not x.startswith("VC") for x in w); rain = any(re.search("RA|DZ|GR|GS|SN|PL|UP", x) and not x.startswith("VC") for x in w)
            wet = any(re.search("RA|DZ|GR|GS|SN|PL|UP|TS|SH|FC|SQ", x) for x in hour)
            yield s, int((fetch.N - la) / fetch.STEP), int((lo - fetch.W) / fetch.STEP), ts or any(x.startswith("+") for x in w), rain, ts, wet

def ranges(days, f, n=2000, seed=7):
    """95 % ranges of f(sum of counts), whole days drawn again."""
    a = np.stack(list(days)); k = np.random.default_rng(seed).integers(0, len(a), (n, len(a)))
    with np.errstate(all="ignore"): return np.nanpercentile([f(a[i].sum(0)) for i in k], [2.5, 97.5])

found = lambda c: c[0] / c[1]
false = lambda c: c[2] / c[3]
def both(c):
    """Hits by hits, misses and false alarms together."""
    p, q = c[0] / c[1], 1 - c[2] / c[3]; return 1 / (1 / p + 1 / q - 1) if p > 0 and q > 0 else 0.0
