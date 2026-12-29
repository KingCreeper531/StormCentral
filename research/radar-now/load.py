"""Radar and forecast at the stations for each moment, at most 4 files at a time; `python load.py open|closed`. Writes x/<day>T<hhmm>.json"""
import datetime as D, gzip, json, math, os, re, sys, urllib.request as U
from concurrent.futures import ThreadPoolExecutor
import eccodes as ec, numpy as np
from scipy.spatial import cKDTree
S = json.load(open("sites.json")); M, H = "https://noaa-mrms-pds.s3.amazonaws.com/", "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/"
MIN = D.timedelta(minutes=1); pool = ThreadPoolExecutor(4)
def get(u, r=None):
    for i in range(3):
        try: return U.urlopen(U.Request(u, headers={"User-Agent": "weather-page-test", **({"Range": f"bytes={r[0]}-{r[1]}"} if r else {})}), timeout=90).read()
        except Exception as e:
            if i == 2 or getattr(e, "code", 0) == 404: raise
def grid(b):
    g = ec.codes_new_from_message(b); v = ec.codes_get_values(g); ni = ec.codes_get(g, "Ni") if ec.codes_is_defined(g, "Ni") else ec.codes_get(g, "Nx"); return g, v, ni
# Of the radar grid: the cells around each station by distance.
CELLS = []
for _, la, lo, _ in S:
    y0, x0, c = (54.995 - la) * 100, (lo + 129.995) * 100, math.cos(math.radians(la)); Y, X, R = [], [], []
    for y in range(int(y0) - 10, int(y0) + 12):
        for x in range(int(x0) - 14, int(x0) + 16):
            km = math.hypot((y - y0) * 1.112, (x - x0) * 1.112 * c)
            if km <= 10 and 0 <= y < 3500 and 0 <= x < 7000: Y.append(y); X.append(x); R.append(km)
    CELLS.append((np.array(Y) * 7000 + np.array(X), np.array(R)))
def newest(prod, lev, t, most):
    """The newest picture at or before t, at most `most` minutes older."""
    ks = []
    for h in {f"{t:%Y%m%d-%H}", f"{t - most * MIN:%Y%m%d-%H}"}:
        ks += re.findall(r"<Key>([^<]+)</Key>", get(f"{M}?list-type=2&prefix=CONUS/{prod}_{lev}/{h[:8]}/MRMS_{prod}_{lev}_{h}").decode())
    at = lambda k: D.datetime.strptime(k[-24:-9], "%Y%m%d-%H%M%S")
    ok = [k for k in ks if t - most * MIN <= at(k) <= t]
    if not ok: raise LookupError(f"no {prod} at {t}")
    k = max(ok, key=at); return at(k), k
def radar(k):
    g, v, _ = grid(gzip.decompress(get(M + k))); assert abs(ec.codes_get(g, "latitudeOfFirstGridPointInDegrees") - 54.995) < .001 and v.size == 24500000; ec.codes_release(g); o = []
    for i, r in CELLS:
        w = v[i]
        o.append(None if (w[r <= 2] < -900).any() else [round(float(x), 1) for x in (w[np.argmin(r)], w[r <= 2].max(), np.median(w[r <= 2]), np.median(w[r <= 5]), w[r <= 5].max(), w.max())])
    return o
def index(k):
    g, v, _ = grid(gzip.decompress(get(M + k))); ec.codes_release(g); return [round(float(v[i[np.argmin(r)]]), 2) for i, r in CELLS]
NEAR = None
def field(b):
    global NEAR
    g = ec.codes_new_from_message(b); v = ec.codes_get_values(g)
    if NEAR is None:
        la, lo = ec.codes_get_array(g, "latitudes"), ec.codes_get_array(g, "longitudes"); lo = np.where(lo > 180, lo - 360, lo); a, o = np.radians(la), np.radians(lo)
        xyz = lambda a, o: np.c_[np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)]
        NEAR = cKDTree(xyz(a, o)).query(xyz(np.radians([s[1] for s in S]), np.radians([s[2] for s in S])))[1]
    ec.codes_release(g); return v[NEAR]
def idx(u):
    L = [x.split(":") for x in get(u + ".idx").decode().splitlines()]
    return {(x[3], x[4], x[5]): (int(x[1]), int(L[i + 1][1]) - 1 if i + 1 < len(L) else "") for i, x in enumerate(L)}
def forecast(t):
    run = (t - 100 * MIN).replace(minute=0, second=0); lead = int((t - run) / MIN); b = f"{H}hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrf"; slot = lead // 15 * 15  # the 15 minutes that t lies in begin here
    want = [s for s in range(slot - 60, slot + 61, 15) if s >= 0]; files = sorted({(s + 15 + 59) // 60 for s in want}); I = dict(zip(files, pool.map(lambda f: idx(f"{b}subhf{f:02}.grib2"), files))); jobs = []
    for s in want:
        f = (s + 74) // 60; I_ = I[f]; k = next(k for k in I_ if k[0] == "APCP" and re.match(rf"{s}-{s + 15} min acc", k[2])); jobs.append((f"{b}subhf{f:02}.grib2", I_[k]))
    h = round(lead / 60); u = f"{b}sfcf{h:02}.grib2"; J = idx(u); jobs += [(u, next(v for k, v in J.items() if k[0] == q and k[1] == "2 m above ground")) for q in ("TMP", "DPT")]
    got = [field(x) for x in pool.map(lambda j: get(*j), jobs)]; rain = got[:-2]
    return {"run": f"{run:%Y-%m-%dT%H}", "slot": want.index(slot), "mm": [[round(float(x), 2) for x in r] for r in rain], "tempC": [round(float(x) - 273.15, 1) for x in got[-2]], "dewC": [round(float(x) - 273.15, 1) for x in got[-1]]}
if __name__ == "__main__":
    for o in json.load(open("days.json")):
        if o["closed"] != (sys.argv[1] == "closed"): continue
        for at in o["at"]:
            t = D.datetime.fromisoformat(f"{o['day']}T{at}"); f = f"x/{t:%Y-%m-%dT%H%M}.json"
            if os.path.exists(f): continue
            try:
                a, k = newest("MergedBaseReflectivityQC", "00.50", t - 5 * MIN, 10); more = [newest("MergedBaseReflectivityQC", "00.50", a - n * MIN, 4) for n in (10, 20)]; q = newest("RadarQualityIndex", "00.00", t - 5 * MIN, 10)
                pics = list(pool.map(radar, [k, more[0][1], more[1][1]])); json.dump({"t": f"{t}", "radar": [f"{a}", *(f"{m[0]}" for m in more)], "dbz": pics, "rqi": index(q[1]), "hrrr": forecast(t)}, open(f, "w")); print(f, flush=True)
            except Exception as e: print("MISSING", f, repr(e)[:200], flush=True)
    print("DONE")
