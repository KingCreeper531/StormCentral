"""How long does a rotation last, and is it the storm that ends or the radar's list that loses it?
usage: lasting.py open|closed
Every storm once: the first look at which it has been turning for 10 minutes (3 looks or more), rank 5 or more, moving 6-40 m/s,
30-100 km from the radar now and at the place expected 30 minutes later, with no hill in the beam at either place.
'Still rotating': the same radar lists any rotation within 15 km of the expected place, 25-35 minutes later. By place, so renamed cells don't matter.
Chance: the same question at the same distance from the radar, turned by 90, 180 and 270 degrees.
Second radar: another weather radar 30-100 km from both places that listed this rotation too at the start (10 km, 6 minutes).
Before: the same storm's place 30 minutes earlier - was there already a rotation listed?"""
import sys, glob
from common import *
from terrain import Terrain
import pickle
KM = 111.195
_, SITES = pickle.load(open(f"{PREP}/shapes.pkl", "rb"))
SITES = SITES[SITES.la.between(24, 50) & SITES.lo.between(-125.5, -66)]
def near(M, X, Y, m, x, y, a, b, rad):
    """is there an entry with time in [m+a, m+b] and place within rad?"""
    lo, hi = np.searchsorted(M, m+a), np.searchsorted(M, m+b, "right")
    return np.array([bool(j > i) and bool((np.hypot(X[i:j]-p, Y[i:j]-q) <= rad).any()) for i, j, p, q in zip(lo, hi, x, y)], bool)
def storms(which, years=range(2009, 2027)):
    T = Terrain(); d = pd.concat([pd.read_parquet(f"{PREP}/{which}-tr-{y}.parquet", columns=["WSR_ID","day","m","t","x","y","LAT","LON","track","u","v","rank","LL_ROT_VEL"]) for y in years]).sort_values("m")
    by = {w: g for w, g in d.groupby("WSR_ID")}; out = []
    for w, g in by.items():
        if w not in SITES.index: continue
        s = SITES.loc[w]; q = g.groupby(["day", "track"]); p = g[g.u.notna() & (g["rank"] >= 5) & (g.m-q.m.transform("min") >= 10)]
        sp = np.hypot(p.u, p.v)*60/3.6; p = p[(sp >= 6) & (sp <= 40)].groupby(["day", "track"]).head(1).copy()
        p["speed"] = np.hypot(p.u, p.v)*60/3.6; p["r0"] = np.hypot(p.x, p.y); p["ex"], p["ey"] = p.x+30*p.u, p.y+30*p.v; p["r1"] = np.hypot(p.ex, p.ey)
        p = p[p.r0.between(30, 100) & p.r1.between(30, 100)]
        if not len(p): continue
        hz = T.horizon(s.la, s.lo); az = lambda a, b: np.degrees(np.arctan2(a, b)).astype(int) % 360
        ok = (hz[az(p.x, p.y), p.r0.astype(int)-1] < .4) & (hz[az(p.ex, p.ey), p.r1.astype(int)-1] < .4); p = p[ok]
        if not len(p): continue
        M, X, Y = (g[c].to_numpy(float) for c in ("m", "x", "y")); m = p.m.to_numpy()
        for t in (10, 20, 30, 45, 60):
            p[f"s{t}"] = near(M, X, Y, m, p.x+t*p.u, p.y+t*p.v, t-5, t+5, 15)
        p["s30_25km"] = near(M, X, Y, m, p.ex, p.ey, 25, 35, 25); p["s30_long"] = near(M, X, Y, m, p.ex, p.ey, 20, 45, 15)
        p["chance"] = np.mean([near(M, X, Y, m, a, b, 25, 35, 15) for a, b in ((-p.ey, p.ex), (-p.ex, -p.ey), (p.ey, -p.ex))], 0)
        first = g.groupby(["day", "track"]).m.transform("min"); p["bx"], p["by"] = p.x-30*p.u, p.y-30*p.v
        p["before"] = near(M, X, Y, m, p.bx, p.by, -35, -25, 15); p["rb"] = np.hypot(p.bx, p.by)
        # second radar
        p["two"] = False; p["two30"] = False
        c = np.cos(np.radians(s.la)); la1 = s.la+p.ey/KM; lo1 = s.lo+p.ex/(KM*c)
        for o in SITES.index[(np.hypot((SITES.la-s.la)*KM, (SITES.lo-s.lo)*KM*c) < 200) & (SITES.index != w)]:
            if o not in by or o in TDWR or w in TDWR: continue
            z = SITES.loc[o]; h = by[o]; f = lambda la, lo: ((lo-z.lo)*KM*np.cos(np.radians((la+z.la)/2)), (la-z.la)*KM)
            x0, y0 = f(p.LAT, p.LON); x1, y1 = f(la1, lo1); A = np.hypot(x0, y0).between(30, 100) & np.hypot(x1, y1).between(30, 100)
            i = np.flatnonzero(A)
            if len(i) == 0: continue
            H = [h[k].to_numpy(float) for k in ("m", "x", "y")]
            st = near(*H, m[i], x0.iloc[i], y0.iloc[i], -6, 6, 10); th = near(*H, m[i], x1.iloc[i], y1.iloc[i], 25, 35, 15)
            p.iloc[i, p.columns.get_loc("two")] |= st; p.iloc[i, p.columns.get_loc("two30")] |= st & th
        out.append(p)
    p = pd.concat(out); p["week"] = p.day//7; return p.reset_index(drop=True)
# airport radars: their names repeat a city's airport and they sit within a few dozen km of a weather radar; found by their shorter reach
def tdwr():
    f = f"{PREP}/reach.csv"
    if not os.path.exists(f):
        a = pd.concat([pd.read_parquet(g, columns=["WSR_ID", "x", "y"]) for g in glob.glob(f"{PREP}/open-tr-*.parquet")]); a["r"] = np.hypot(a.x, a.y)
        a.groupby("WSR_ID").r.quantile(.999).to_csv(f)
    r = pd.read_csv(f, index_col=0).r; return set(r.index[r < 125])
TDWR = tdwr()
def rng(p, col, n=2000):
    g = p.groupby("week")[col].agg(["sum", "count"]).to_numpy(float); R = np.random.default_rng(1); w = R.multinomial(len(g), np.ones(len(g))/len(g), n)
    z = w@g; return "%.1f (%.1f to %.1f)" % (100*p[col].mean(), *np.percentile(100*z[:, 0]/z[:, 1], [2.5, 97.5]))
if __name__ == "__main__":
    which = sys.argv[1]; p = storms(which); p.to_parquet(f"{PREP}/lasting-{which}.parquet"); p = p.astype({c: float for c in p if p[c].dtype == bool})
    print(len(p), "storms", p.day.nunique(), "days; airport radars left out of the second-radar check:", len(TDWR))
    for t in (10, 20, 30, 45, 60):
        q = p[np.hypot(p.x+t*p.u, p.y+t*p.v).between(30, 100)]; print(f"listed again after {t} min: {rng(q, f's{t}')}")
    for n, c in (("30 min, 25 km around", "s30_25km"), ("20-45 min", "s30_long"), ("by chance elsewhere", "chance")): print(n, rng(p, c))
    for a, b in ((5, 6), (7, 9), (10, 25)): q = p[p["rank"].between(a, b)]; print(f"rank {a}-{b}: n {len(q)}", rng(q, "s30"))
    q = p[(p.r0 < 65) & (p.r1 < 65)]; print("both within 65 km: n", len(q), rng(q, "s30"))
    q = p[p.two == 1]; l = q[q.s30 == 0]; print("two radars at the start: n", len(q), "first:", rng(q, "s30"), "| lost by the first, listed by the second:", rng(l, "two30")); q = q.assign(e=np.maximum(q.s30, q.two30)); print("either radar", rng(q, "e"))
    q = p[p.rb.between(30, 100)]; print("already listed 30 min before: n", len(q), rng(q, "before"))
