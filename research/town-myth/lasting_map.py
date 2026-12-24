"""The same question without the radars' list: NOAA's merged map of low-level turning (MRMS azimuthal shear, 0-2 km), which has no storm list in it.
usage: lasting_map.py open|closed [number of storms]     A random sample of the storms in lasting.py, at most 2 a day, since 15 October 2020.
For each: the strongest turning within 15 km now, 30 minutes later at the expected place, and at the same distance from the radar
turned by 180 degrees (chance). Three maps of 2 minutes each time. At most 4 downloads at a time."""
import sys, gzip, re, math, urllib.request, tempfile
from concurrent.futures import ThreadPoolExecutor
from common import *
import eccodes as ec, pickle
P = "MergedAzShear_0-2kmAGL_00.50"; B = "https://noaa-mrms-pds.s3.amazonaws.com/"; KM = 111.195
def get(u):
    for i in range(3):
        try: return urllib.request.urlopen(u, timeout=60).read()
        except Exception as e: err = e
    raise err
def names(t):
    x = get(f"{B}?list-type=2&prefix=CONUS/{P}/{t:%Y%m%d}/MRMS_{P}_{t:%Y%m%d-%H}").decode(); return re.findall(r"<Key>([^<]+)", x)
def grid(key):
    g = ec.codes_new_from_message(gzip.decompress(get(B+key)))
    try:
        ni, nj = ec.codes_get(g, "Ni"), ec.codes_get(g, "Nj"); la, lo = ec.codes_get(g, "latitudeOfFirstGridPointInDegrees"), ec.codes_get(g, "longitudeOfFirstGridPointInDegrees")
        return ec.codes_get_values(g).reshape(nj, ni).astype("f4"), la, lo-360 if lo > 180 else lo, ec.codes_get(g, "iDirectionIncrementInDegrees")
    finally: ec.codes_release(g)
def top(G, lat, lon, rad=15):
    A, la0, lo0, d = G; dy, dx = rad/KM, rad/KM/math.cos(math.radians(lat)); i0, i1, j0, j1 = int((la0-lat-dy)/d), int((la0-lat+dy)/d)+1, int((lon-dx-lo0)/d), int((lon+dx-lo0)/d)+1
    if i0 < 0 or j0 < 0 or i1 > A.shape[0] or j1 > A.shape[1]: return np.nan
    s = A[i0:i1, j0:j1]; yy = la0-d*np.arange(i0, i1)[:, None]; xx = lo0+d*np.arange(j0, j1)[None]
    s = np.where((np.hypot((yy-lat)*KM, (xx-lon)*KM*math.cos(math.radians(lat))) <= rad) & (s > -90), s, np.nan)
    return np.nanpercentile(s, 99.9) if np.isfinite(s).any() else np.nan      # about the 4 strongest of 3,000 points; units 0.001/s
def one(r):
    out = {}
    try:
        for nm, dt in (("now", 0), ("later", 30)):
            t = r.t+pd.Timedelta(minutes=dt); ks = sorted(set(names(t-pd.Timedelta(minutes=4))+names(t+pd.Timedelta(minutes=4))))
            tt = [abs((pd.Timestamp(k[-24:-9].replace("-", "T"))-t).total_seconds()) for k in ks]; ks = [ks[i] for i in np.argsort(tt)[:3] if sorted(tt)[2] < 400]
            G = [grid(k) for k in ks]
            pts = {"now": (r.LAT, r.LON)} if dt == 0 else {"later": (r.la1, r.lo1), "elsewhere": (r.la2, r.lo2)}
            for n, (a, b) in pts.items(): out[n] = np.max([top(g, a, b) for g in G])
    except Exception as e: out["err"] = repr(e)[:80]
    return out
if __name__ == "__main__":
    which, n = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 300; p = pd.read_parquet(f"{PREP}/lasting-{which}.parquet"); _, S = pickle.load(open(f"{PREP}/shapes.pkl", "rb"))
    p = p[p.t >= "2020-10-15"].sample(frac=1, random_state=7).groupby("day").head(2).head(n).copy(); s = S.loc[p.WSR_ID]; c = KM*np.cos(np.radians(s.la.to_numpy()))
    p["la1"], p["lo1"], p["la2"], p["lo2"] = s.la.to_numpy()+p.ey/KM, s.lo.to_numpy()+p.ex/c, s.la.to_numpy()-p.ey/KM, s.lo.to_numpy()-p.ex/c
    with ThreadPoolExecutor(4) as X: o = pd.DataFrame(list(X.map(one, p.itertuples())))
    if "err" in o: print(o.err.value_counts().head())
    p = p.reset_index(drop=True).join(o); p.to_parquet(f"{PREP}/lasting-map-{which}.parquet"); p = p.dropna(subset=["now", "later", "elsewhere"])
    print("storms", len(p), "days", p.day.nunique()); print(p[["now", "later", "elsewhere"]].describe().round(1).to_string())
    for thr in (3, 4, 5, 6, 8, 10):
        print(thr, *(f"{c} {100*(p[c] >= thr).mean():.0f}" for c in ("now", "later", "elsewhere")), "| of those now:", round(100*(p[p.now >= thr].later >= thr).mean()), "listed again", round(100*p[p.now >= thr].s30.mean()), "| lost by the list, still on the map", round(100*(p[(p.now >= thr) & ~p.s30.astype(bool)].later >= thr).mean()))
