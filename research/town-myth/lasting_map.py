"""The same question without the radars' list: NOAA's merged map of low-level turning (MRMS azimuthal shear, 0-2 km), which has no storm list in it.
usage: lasting_map.py open|closed [number of storms]     A random sample of the storms in lasting.py, at most 2 a day, since 15 October 2020.
For each: the strongest turning within 15 km now, 30 minutes later at the expected place, and at the same distance from the radar
turned by 180 degrees (old chance place) and 35 km to either side of the expected place. Three maps of 2 minutes each time. At most 4 downloads at a time."""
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
            pts = {"now": (r.LAT, r.LON)} if dt == 0 else {"later": (r.la1, r.lo1), "elsewhere": (r.la2, r.lo2), "side1": (r.la3, r.lo3), "side2": (r.la4, r.lo4)}
            for n, (a, b) in pts.items():
                if a == a: out[n] = np.max([top(g, a, b) for g in G])
    except Exception as e: out["err"] = repr(e)[:80]
    return out
def report(p, which):
    from stormy import stormy
    p = p.dropna(subset=["now", "later", "elsewhere"]).copy(); p["st"] = stormy(which, p.t, p.LAT, p.LON); p["week"] = p.day//7
    print("storms on the map", len(p), "| with a strong storm beside them", int(p.st.sum())); p = p[p.st]; g = {w: q for w, q in p.groupby("week")}; ks = list(g); R = np.random.default_rng(1)
    q5 = lambda q: q[q.now >= 5]
    S = np.stack([np.where(p[c].isna(), np.nan, p[c] >= 5) for c in ("side1", "side2")]); n = (~np.isnan(S)).sum(0); p["beside"] = np.where(n > 0, np.nansum(S, 0)/np.maximum(n, 1), np.nan); g = {w: q for w, q in p.groupby("week")}
    F = {"MAIN: turning 5 or more now, still 5 or more after 30 min, %": lambda q: 100*(q5(q).later >= 5).mean(), "35 km beside it, %": lambda q: 100*q5(q).beside.mean(), "MAIN: difference to 35 km beside it, points": lambda q: 100*((q5(q).later >= 5).mean()-q5(q).beside.mean()), "the same at the old chance place, %": lambda q: 100*(q5(q).elsewhere >= 5).mean(),
         "difference to the old chance place, points": lambda q: 100*((q5(q).later >= 5).mean()-(q5(q).elsewhere >= 5).mean()), "middle value now": lambda q: q.now.median(), "middle value after 30 min": lambda q: q.later.median(), "middle value at a chance place": lambda q: q.elsewhere.median(),
         "weaker after 30 min, %": lambda q: 100*(q5(q).later < q5(q).now).mean(), "gone from the radar's list but 5 or more on the map, %": lambda q: 100*(q5(q)[~q5(q).s30.astype(bool)].later >= 5).mean(), "listed again, %": lambda q: 100*q5(q).s30.mean()}
    bs = {n: [] for n in F}
    for _ in range(1000):
        z = pd.concat([g[ks[i]] for i in R.integers(0, len(ks), len(ks))])
        for n, f in F.items(): bs[n].append(f(z))
    print("used", len(p), "of them 5 or more now", len(q5(p)), "days", p.day.nunique())
    for n, f in F.items(): print(f"{n}: {f(p):.1f} ({np.nanpercentile(bs[n], 2.5):.1f} to {np.nanpercentile(bs[n], 97.5):.1f})")
if __name__ == "__main__":
    which, n = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 300
    if n == 0: report(pd.read_parquet(f"{PREP}/lasting-map-{which}.parquet"), which); sys.exit()
    p = pd.read_parquet(f"{PREP}/lasting-{which}.parquet"); _, S = pickle.load(open(f"{PREP}/shapes.pkl", "rb"))
    p = p[p.t >= "2020-10-15"].sample(frac=1, random_state=7).groupby("day").head(2).head(n).copy(); s = S.loc[p.WSR_ID]; c = KM*np.cos(np.radians(s.la.to_numpy()))
    p["la1"], p["lo1"], p["la2"], p["lo2"] = s.la.to_numpy()+p.ey/KM, s.lo.to_numpy()+p.ex/c, s.la.to_numpy()-p.ey/KM, s.lo.to_numpy()-p.ex/c
    un, vn = p.u/np.hypot(p.u, p.v), p.v/np.hypot(p.u, p.v)
    for sg, a, b in ((-1, "la3", "lo3"), (1, "la4", "lo4")):      # 35 km to either side of the expected place, if 30-100 km from the radar: the next storm in the line
        x, y = p.ex-35*sg*vn, p.ey+35*sg*un; ok = np.hypot(x, y).between(30, 100); p[a], p[b] = (s.la.to_numpy()+y/KM).where(ok), (s.lo.to_numpy()+x/c).where(ok)
    with ThreadPoolExecutor(4) as X: o = pd.DataFrame(list(X.map(one, p.itertuples())))
    if "err" in o: print(o.err.value_counts().head())
    p = p.reset_index(drop=True).join(o); p.to_parquet(f"{PREP}/lasting-map-{which}.parquet"); report(p, which)
