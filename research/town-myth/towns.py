"""Rotating storms passing within 10 km of the 20 towns with a belief, against points at the same distance from the same radar
in the other directions. usage: towns.py open|closed blind|real    'blind' lets a random ring point play the town."""
import sys, glob, math, pickle, shapely
from common import *
from terrain import Terrain
KM = 111.195
def table(which):
    T = Terrain(); store, sites = pickle.load(open(f"{PREP}/shapes.pkl", "rb")); tw = pd.read_csv(f"{HERE}/towns.csv"); rows = []
    import shapefile
    from shapely.geometry import shape, Point
    nation = shape(next(shapefile.Reader(f"{RAW}/geo/cb_2020_us_nation_5m/cb_2020_us_nation_5m.shp").iterShapes()).__geo_interface__); shapely.prepare(nation)
    fs = sorted(glob.glob(f"{PREP}/{which}-tr-*.parquet"))
    for w, s in sites.iterrows():
        x = (tw.lon-s.lo)*KM*np.cos(np.radians((tw.lat+s.la)/2)); y = (tw.lat-s.la)*KM; r = np.hypot(x, y); near = np.flatnonzero(r.between(25, 155))
        if len(near) == 0 or not 24 < s.la < 50: continue
        d = pd.concat([pd.read_parquet(f, filters=[("WSR_ID", "==", w)], columns=["day","track","m","x","y","u","v","rank"]) for f in fs])
        g = d.groupby(["day", "track"]); age = g.m.transform("max")-g.m.transform("min"); sp = np.hypot(d.u, d.v)*60/3.6
        d = d[(age >= 10) & (g["rank"].transform("max") >= 5) & (sp.groupby([d.day, d.track]).transform("median").between(6, 40))]
        hz = T.horizon(s.la, s.lo); X, Y = d.x.to_numpy(), d.y.to_numpy()
        for i in near:
            for k in range(24):
                a = math.atan2(x[i], y[i])+math.radians(15*k); px, py = r[i]*math.sin(a), r[i]*math.cos(a)
                if k and math.hypot(px-x[i], py-y[i]) < 20: continue
                if hz[int(math.degrees(a)) % 360, int(r[i])-1] > .4: continue
                if not nation.contains(Point(s.lo+px/(KM*math.cos(math.radians(s.la))), s.la+py/KM)): continue
                h = d[np.hypot(X-px, Y-py) <= 10]; h = h.groupby(["day", "track"]).size().reset_index()
                c = h.groupby(h.day//7).size()
                rows += [(tw.town[i], w, round(r[i]), k, wk, n) for wk, n in c.items()] or []
                rows.append((tw.town[i], w, round(r[i]), k, -1, 0))        # so that points without a storm count too
    return pd.DataFrame(rows, columns="town radar range k week n".split())
def ratio(t, n=1000, seed=1, first=0, level=95):
    """town / mean of its ring, all towns together; ranges from drawing weeks and towns again"""
    ring = t[t.k != first]; keys = t[t.k == first][["town", "radar"]].drop_duplicates()
    nk = ring.groupby(["town", "radar"]).k.nunique().rename("nk").reset_index(); t = t.merge(keys).merge(nk)
    a = t[t.k == first].groupby(["town", "week"]).n.sum(); b = t[t.k != first].assign(q=lambda z: z.n/z.nk).groupby(["town", "week"]).q.sum()
    c = pd.concat([a, b], axis=1).fillna(0).reset_index(); T, ti = np.unique(c.town, return_inverse=True); W, wi = np.unique(c.week, return_inverse=True)
    per = c.groupby("town")[["n", "q"]].sum(); est = 100*(c.n.sum()/c.q.sum()-1); rng = np.random.default_rng(seed); bs = []
    for _ in range(n):
        w = rng.multinomial(len(W), np.ones(len(W))/len(W))[wi]*rng.multinomial(len(T), np.ones(len(T))/len(T))[ti]; bs.append(100*((w*c.n).sum()/(w*c.q).sum()-1))
    return est, *np.percentile(bs, [50-level/2, 50+level/2]), per
if __name__ == "__main__":
    which, mode = sys.argv[1:3]; f = f"{PREP}/towns-{which}.parquet"
    if not os.path.exists(f): table(which).to_parquet(f)
    t = pd.read_parquet(f)
    if mode == "blind":
        t = t[t.k > 0]; rng = np.random.default_rng(5); E = []
        for rep in range(20):
            p = t.groupby(["town", "radar"]).k.unique().map(rng.choice); q = t.copy()
            q["k"] = np.where(q.k == pd.MultiIndex.from_frame(q[["town", "radar"]]).map(p), 0, q.k); E.append(ratio(q, 200)[:3])
        E = np.array(E); print("blind: mean %.1f sd %.1f, half range %.1f, range holds 0 in %d of 20" % (E[:, 0].mean(), E[:, 0].std(), (E[:, 2]-E[:, 1]).mean()/2, ((E[:, 1] < 0) & (E[:, 2] > 0)).sum()))
        print("town-radar pairs", len(t[["town", "radar"]].drop_duplicates()), "towns", t.town.nunique())
    else:
        e, lo, hi, per = ratio(t); print(f"towns against their rings: {e:.1f}% ({lo:.1f} to {hi:.1f})"); per["pct"] = 100*(per.n/per.q-1); print(per.round(1).to_string())
