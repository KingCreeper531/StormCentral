"""How much rotation is left behind the real shapes, compared with the fake ones.
1. expected: a model learned from paths to nowhere in particular says how much rotation a storm normally has left,
   from what the radar saw before (strength, age, distance before and after, height, speed, season, hour, how busy the last hour was).
   It's always learned on other weeks than it's used on.
2. left = sum(rotation after) / sum(expected). The result is left(real) / left(fake) - 1.
3. ranges: whole weeks and whole places drawn again at the same time (a city, or for rivers, lakes and hills a radar)."""
import sys, json
from common import *
from sklearn.ensemble import HistGradientBoostingRegressor as H
F = "LL_ROT_VEL MAX_RV_KTS rank low_topped LL_BASE DEPTH_KFT prev age r0 r1 rmin tin tout speed u v month hour la lo block busy busyv year".split()
def load(which, mode):
    d = pd.read_parquet(f"{PREP}/x-{which}-{mode}.parquet"); d["month"] = d.t.dt.month; d["hour"] = d.t.dt.hour; d["year"] = d.t.dt.year
    d["LL_ROT_VEL"] = d.LL_ROT_VEL.clip(0, 120); d["low_topped"] = d.low_topped.astype(int); d["week"] = d.day//7
    n = pd.read_csv(f"{HERE}/shapes.csv").set_index("shape").name.fillna("")
    d["place"] = np.where(d.kind == "city", d.fid.map(n), d.WSR_ID) if mode != "any" else d.WSR_ID
    d["alive"] = (d.rk >= 5).astype(float); return d
def expect(train, sets, folds=5):
    fold = lambda d: (d.week*2654435761 % 2**32) % folds
    for y in ("rot", "alive"):
        for d in sets: d["e_"+y] = 0.
        for k in range(folds):
            t = train[fold(train) != k]
            m = H(max_iter=200, learning_rate=.05, max_leaf_nodes=16, min_samples_leaf=200, l2_regularization=5, random_state=0).fit(t[F], t[y])
            for d in sets:
                i = fold(d) == k
                if i.any(): d.loc[i, "e_"+y] = np.maximum(m.predict(d.loc[i, F]), .02*(1 if y == "alive" else 20))
FAKES = pd.read_csv(f"{HERE}/shapes.csv").set_index("shape").fakes
def twins(b): return FAKES - b.attrs.get("minus", 0)
def compare(a, b, y="rot", n=2000, seed=1, twoway=True, level=95):
    """a = real, b = fake. Returns the difference in percent with its 95% range, and left(real), left(fake)."""
    # every shape counts the same whether it has 2 fake twins or 23; a shape without a fake crossing is left out
    a = a[a.fid.isin(b.fid)]; b = b.copy(); wt = 1/b.fid.map(twins(b)); b[y] *= wt; b["e_"+y] *= wt
    rng = np.random.default_rng(seed); c = pd.concat([a.assign(g=0), b.assign(g=1)])
    c = c.groupby(["g", "week", "place"], as_index=False)[[y, "e_"+y]].sum()
    wk, wi = np.unique(c.week, return_inverse=True); pl, pi = np.unique(c.place.astype(str), return_inverse=True)
    g, Y, E = c.g.to_numpy(), c[y].to_numpy(float), c["e_"+y].to_numpy(float)
    r = lambda w: np.bincount(g, w*Y, 2)/np.maximum(np.bincount(g, w*E, 2), 1e-9)
    q = r(np.ones(len(Y))); bs = np.empty(n)
    for i in range(n):
        w = rng.multinomial(len(wk), np.full(len(wk), 1/len(wk)))[wi].astype(float)
        if twoway: w *= rng.multinomial(len(pl), np.full(len(pl), 1/len(pl)))[pi]
        z = r(w); bs[i] = 100*(z[0]/z[1]-1)
    return 100*(q[0]/q[1]-1), *np.nanpercentile(bs, [50-level/2, 50+level/2]), q
KINDS = dict(city=["city"], water=["river", "lake"], hill=["hill"])
