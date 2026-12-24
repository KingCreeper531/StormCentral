"""Of the storms whose rotation is no longer listed 30 minutes later: is the storm itself still there? Years 2012, 2016, 2020, 2024.
A storm = a cell of the same radar's cell list with 45 (50) dBZ or more within 15 km of the expected place, 25-35 minutes later.
'Silent radar' = that radar listed no cell anywhere in those 10 minutes. Chance as in lasting.py. usage: lasting_cells.py open|closed"""
from lasting import *
which = sys.argv[1]; p = pd.read_parquet(f"{PREP}/lasting-{which}.parquet"); p = p[p.t.dt.year.isin([2012, 2016, 2020, 2024])]; out = []
for y in (2012, 2016, 2020, 2024):
    c = pd.read_parquet(f"{PREP}/{which}-cells-{y}.parquet").sort_values("m"); by = {w: g for w, g in c.groupby("WSR_ID")}
    for w, q in p[p.t.dt.year == y].groupby("WSR_ID"):
        q = q.copy(); s = SITES.loc[w]; g = by.get(w)
        if g is None: continue
        X = ((g.LON-s.lo)*KM*np.cos(np.radians((g.LAT+s.la)/2))).to_numpy(); Y = ((g.LAT-s.la)*KM).to_numpy(); M = g.m.to_numpy(); m = q.m.to_numpy()
        q["heard"] = np.searchsorted(M, m+35, "right") > np.searchsorted(M, m+25); q["c0"] = near(M, X, Y, m, q.x, q.y, -5, 5, 10)
        for d in (45, 50):
            k = g.DBZ.to_numpy() >= d; a = (M[k], X[k], Y[k], m)
            q[f"c{d}"] = near(*a, q.ex, q.ey, 25, 35, 15); q[f"x{d}"] = np.mean([near(*a, u, v, 25, 35, 15) for u, v in ((-q.ey, q.ex), (-q.ex, -q.ey), (q.ey, -q.ex))], 0)
        out.append(q)
q = pd.concat(out); q.to_parquet(f"{PREP}/lasting-cells-{which}.parquet"); q = q.astype({c: float for c in q if q[c].dtype == bool})
print("storms", len(q), "days", q.day.nunique(), "| cell of 45 dBZ at the start", rng(q, "c0"), "| radar heard 30 min later", rng(q, "heard"))
q = q[q.heard == 1]; l = q[q.s30 == 0]; print("rotation listed again", rng(q, "s30"), "(silent radars left out)")
for d in (45, 50): print(f"all: storm of {d} dBZ still there", rng(q, f"c{d}"), "| rotation gone from the list, storm still there", rng(l, f"c{d}"), "| by chance elsewhere", rng(l, f"x{d}"))
