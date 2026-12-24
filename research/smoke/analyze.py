"""Step 5: the comparison. See PLAN.md for the rules; the settings are the constants below.

For each storm: the air 2-3 hours earlier at its place, the smoke at the same time upstream (moved back along the 700 mb wind).
1. A model learns from storms in CLEAN air what hail / lightning to expect from the surroundings (never from the unit it's asked about).
2. What's left over in smoky storms is compared with what's left over in clean storms of the same day, within 800 km and 2 hours.
3. Days are joined into units (episodes); ranges come from drawing whole units again."""
import sys, csv, warnings
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from environment import NAMES, OUT as ENV
from storms import COLS, OUT as ST
from common import *

warnings.filterwarnings("ignore")
SMOKY, CLEAN, KM, HR, MINC, SOFT = 30, 10, 800, 2, 5, 10
AIR = ["mlcape", "mucape", "sbcape", "mlcin", "cape3", "shear", "srh3", "pwat", "z0c", "t500", "t700", "td700", "lapse",
       "t2", "td2", "zs", "w700", "u700", "v700", "hour", "lat", "lon", "doy"]
STORM = ["larea", "h50", "h30"]
IDEAS = {"1 hail, same air": ("lmesh", AIR), "2 flashes, same air": ("lfl", AIR),
         "3 hail, same air and storm": ("lmesh", AIR + STORM), "4 flashes, same air and storm": ("lfl", AIR + STORM)}
META = {r["day"]: r for r in csv.DictReader(open("days.csv"))}
MAPS = np.load(WORK + "/smokemaps.npz")
MAPDAY = {d: i for i, d in enumerate(MAPS["days"])}
MCOL = MAPS["col"]


def near(g, i, j, r):
    """Median of the (2r+1)^2 blocks around each place; g has the fields first."""
    o = np.arange(-r, r + 1)
    ii = np.clip(i[:, None, None] + o[None, :, None], 0, NY - 1)
    jj = np.clip(j[:, None, None] + o[None, None, :], 0, NX - 1)
    return np.nanmedian(g[:, ii, jj].reshape(len(g), len(i), -1), axis=2)


def load(part):
    closed_door(part)
    D = [d for d, m in META.items() if m["part"] == part]
    gone = [d for d in D if not os.path.exists(f"{ST}/{d}.npy")]
    if gone:
        raise SystemExit(f"{len(gone)} of {len(D)} days aren't loaded yet; no result before all are there.")
    air = [(d, h) for d in D for h in (17, 19, 21, 23) if not os.path.exists(f"{ENV}/{d}_{h}.npy")]
    print(f"hours of model air missing: {len(air)} of {4 * len(D)}", air[:10])
    if len(air) > .01 * 4 * len(D):
        raise SystemExit("Too much of the model's air is missing; no result.")
    out = []
    for d, m in META.items():
        p = f"{ST}/{d}.npy"
        if m["part"] != part or not os.path.exists(p):
            continue
        s = pd.DataFrame(np.load(p), columns=COLS)
        for h in (17, 19, 21, 23):
            q = s[(s.hour == h + 2) | (s.hour == h + 3)].copy()
            e = f"{ENV}/{d}_{h}.npy"
            if not len(q) or not os.path.exists(e):
                continue
            g = np.load(e)
            i, j = ll2ij(q.lat, q.lon)
            q[NAMES] = near(g, (i // BLK).astype(int), (j // BLK).astype(int), 2).T
            hrs = (q.hour - h).values
            # upstream; wind is along the grid, so rows and columns in 3 km steps
            bi = (i - q.v700.values * 3.6 * hrs / 3) // BLK
            bj = (j - q.u700.values * 3.6 * hrs / 3) // BLK
            k = [NAMES.index("col"), NAMES.index("sfc"), NAMES.index("refc")]
            q[["col", "sfc", "upz"]] = near(g[k], bi.astype(int), bj.astype(int), 1).T
            q["bi"], q["bj"] = bi.astype(int), bj.astype(int)
            out.append(q.assign(day=d, unit=m["unit"], spell=m["spell"]))
    s = pd.concat(out, ignore_index=True)
    s["shear"] = np.hypot(s.us6, s.vs6)
    s["w700"] = np.hypot(s.u700, s.v700)
    s["lapse"] = s.t700 - s.t500
    s["doy"] = pd.to_datetime(s.day).dt.dayofyear
    s["larea"] = np.log(s.area)
    s["h50"], s["h30"] = s.et50 - s.z0c / 1000, s.et30 - s.z0c / 1000
    s["lmesh"], s["lfl"] = np.log(s.mesh.clip(1, 100)), np.log1p(s.flashes)
    s = s[(s.zs > 1) & s.lfl.notna() & s.lmesh.notna() & s.mlcape.notna()].reset_index(drop=True)
    return s


def radar(s):
    """The nearest weather radar to each storm, and how far it is (km)."""
    R = pd.read_csv("radars.csv")
    d = 111.2 * np.hypot(s.lat.values[:, None] - R.lat.values, (s.lon.values[:, None] - R.lon.values) * np.cos(np.radians(s.lat.values))[:, None])
    k = d.argmin(1)
    return R.radar.values[k], d[np.arange(len(s)), k]


def mapcol(s, shift=0, year=None):
    """The 18 UTC smoke map of another day at each storm's place."""
    v = np.full(len(s), np.nan)
    i, j = s.bi.clip(0, NY - 1).values, s.bj.clip(0, NX - 1).values
    for d, w in s.groupby("day").indices.items():
        t = dt.date.fromisoformat(d)
        t = t.replace(year=year) if year else t + dt.timedelta(shift)
        k = MAPDAY.get(str(t))
        if k is not None:
            v[w] = MCOL[k, i[w], j[w]]
    return v


def leftover(s, clean, y, X, seed=0, folds=5, again=0, lift=0):
    U = np.array(sorted(s.unit.unique()))
    f = pd.Series(np.random.default_rng(seed).permutation(len(U)) % folds, U)[s.unit].values
    r = np.full(len(s), np.nan)
    Xa, ya = s[X].values, s[y].values - lift
    for k in range(folds):
        tr, te = (f != k) & clean, f == k
        m = HistGradientBoostingRegressor(max_iter=250, learning_rate=.06, max_leaf_nodes=20, min_samples_leaf=60,
                                          l2_regularization=5, random_state=0).fit(Xa[tr], ya[tr])
        r[te] = ya[te] - m.predict(Xa[te])
    if again:
        # some days are lively everywhere; take that out of what the model learns from, then learn once more
        day = s.day.values[clean]
        lift = pd.Series(r[clean]).groupby(day).agg(lambda v: v.sum() / (len(v) + 10))
        return leftover(s, clean, y, X, seed, folds, again - 1, s.day.map(lift).fillna(0).values)
    return r


def chance(s, smoky, clean, X, seed=0, folds=5):
    """How likely smoke is in such surroundings (never learned from the unit it's asked about)."""
    U = np.array(sorted(s.unit.unique()))
    f = pd.Series(np.random.default_rng(seed).permutation(len(U)) % folds, U)[s.unit].values
    e, use, Xa = np.full(len(s), .5), smoky | clean, s[X].values
    for k in range(folds):
        tr = (f != k) & use
        m = HistGradientBoostingClassifier(max_iter=120, learning_rate=.06, max_leaf_nodes=12, min_samples_leaf=100,
                                           l2_regularization=5, random_state=0).fit(Xa[tr], smoky[tr])
        e[f == k] = m.predict_proba(Xa[f == k])[:, 1]
    return e.clip(.01, .99)


def pairs(s, smoky, clean, e=None):
    """For each day: the smoky storms with their clean partners (as weights), so many outcomes can share it.
    With e, storms count more the more their surroundings occur both with and without smoke."""
    e = np.full(len(s), .5) if e is None else e
    P = []
    for d, w in s.groupby("day").indices.items():
        a, c = w[smoky[w]], w[clean[w]]
        if not len(a) or len(c) < MINC:
            continue
        la, lo, h = s.lat.values, s.lon.values, s.hour.values
        dist = 111.2 * np.hypot(la[a][:, None] - la[c], (lo[a][:, None] - lo[c]) * np.cos(np.radians(la[a]))[:, None])
        ok = (dist < KM) & (np.abs(h[a][:, None] - h[c]) <= HR)
        g = ok.sum(1) >= MINC
        if g.any():
            ok = ok[g] * e[c]
            ok /= ok.sum(1, keepdims=True)
            v = 1 - e[a[g]]
            v /= v.sum()
            na, nc = 1 / (v ** 2).sum(), 1 / ((v @ ok) ** 2).sum()        # storms that really count
            n = na * nc / (na + nc) * (2 * (1 - e[a[g]]).mean())
            P.append((d, a[g], c, ok, n / (n + SOFT), v))
    return P


def daily(P, r):
    return np.array([v @ (r[a] - W @ r[c]) for d, a, c, W, w, v in P])


def summary(P, e, B=20000, seed=1, by="unit"):
    """Weighted mean, range and p from drawing whole units again."""
    w = np.array([p[4] for p in P])
    u = np.array([META[p[0]][by] for p in P])
    U = np.unique(u)
    N, W = np.array([(w * e)[u == k].sum() for k in U]), np.array([w[u == k].sum() for k in U])
    m = N.sum() / W.sum()
    # small number of units: t-like widening of the draw
    q = np.random.default_rng(seed).integers(len(U), size=(B, len(U)))
    b = N[q].sum(1) / W[q].sum(1)
    b = m + (b - m) * np.sqrt(len(U) / max(len(U) - 1, 1))
    lo, hi, lo4, hi4 = np.percentile(b, [2.5, 97.5, .625, 99.375])
    p = min(1, 2 * min((b <= 0).mean(), (b >= 0).mean()) + 1 / B)
    big = U[np.argmax(W)]
    k = U != big
    return dict(m=m, lo=lo, hi=hi, lo4=lo4, hi4=hi4, p=p, se=b.std(), units=len(U), days=len(P), smoky=sum(len(x[1]) for x in P),
                big=big, nobig=N[k].sum() / W[k].sum() if k.any() else np.nan)


def against(P, e, Q, g, B=20000, seed=2):
    """The real difference minus the fake one: whole units drawn, the same ones for both."""
    U = np.unique([META[p[0]]["unit"] for p in P + Q])
    T = []
    for X, v in ((P, e), (Q, g)):
        w, u = np.array([p[4] for p in X]), np.array([META[p[0]]["unit"] for p in X])
        T += [np.array([(w * v)[u == k].sum() for k in U]), np.array([w[u == k].sum() for k in U])]
    m = T[0].sum() / T[1].sum() - T[2].sum() / T[3].sum()
    q = np.random.default_rng(seed).integers(len(U), size=(B, len(U)))
    b = T[0][q].sum(1) / T[1][q].sum(1) - T[2][q].sum(1) / T[3][q].sum(1)
    b = m + (b - m) * np.sqrt(len(U) / (len(U) - 1))
    lo, hi = np.nanpercentile(b, [2.5, 97.5])
    return dict(m=m, lo=lo, hi=hi)


def pct(x):
    return f"{100 * (np.exp(x) - 1):+.1f}%"


def line(name, z):
    return (f"{name:42s} {pct(z['m']):>7s} ({pct(z['lo'])} to {pct(z['hi'])}) p={z['p']:.3f}  units {z['units']}, days {z['days']}, "
            f"smoky storms {z['smoky']}; without {z['big']}: {pct(z['nobig'])}")
