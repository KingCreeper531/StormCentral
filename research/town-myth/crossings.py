"""Every established rotating storm heading straight across a shape (real: k=0, fake: k=1-23).
usage: crossings.py open|closed real|fake      real and fake are written to separate files, so the fakes can be used alone.
Also 'any': the same storms with a path to nowhere in particular, for learning what a storm normally does."""
import sys, pickle, glob, shapely
from multiprocessing import Pool
from common import *
from terrain import Terrain
RMIN, RMAX = 20, 130          # km from the radar, before and after
MINCH = dict(city=6, river=0, lake=3, hill=3)     # shortest way through the shape, km
def outcome(M, X, Y, V, RK, m0, x0, y0, u, v, t_out, ox=0., oy=0.):
    """What the same radar sees 2-14 min after the storm should have left: the strongest low-level rotation (kt) near the
    expected place, 0 if none; and how far to the side of the straight path the nearest one lies."""
    # ox, oy: moves the expected place (km), to see what the same circle catches beside the path
    n = len(m0); ox, oy = np.broadcast_to(ox, n), np.broadcast_to(oy, n); rot = np.zeros(n); rk = np.zeros(n); side = np.full(n, np.nan); sp = np.hypot(u, v)
    lo = np.searchsorted(M, m0+t_out+2); hi = np.searchsorted(M, m0+t_out+14, "right")
    rad = np.minimum(7+.2*sp*t_out, 15)
    for i in range(n):
        a, b = lo[i], hi[i]
        if a == b: continue
        dt = M[a:b]-m0[i]; dx = X[a:b]-x0[i]-ox[i]-u[i]*dt; dy = Y[a:b]-y0[i]-oy[i]-v[i]*dt; q = np.hypot(dx, dy) <= rad[i]
        if q.any():
            rot[i] = V[a:b][q].max(); rk[i] = RK[a:b][q].max()
            j = np.flatnonzero(q)[np.argmax(V[a:b][q])]; side[i] = (dx[j]*-v[i]+dy[j]*u[i])/sp[i]   # + = left of the path
    return rot, rk, side
def work(a):
    which, mode, w = a
    d = pd.concat([pd.read_parquet(f, filters=[("WSR_ID", "==", w)]) for f in sorted(glob.glob(f"{PREP}/{which}-tr-*.parquet"))]).sort_values("m")
    if len(d) < 50: return None
    store, sites = pickle.load(open(f"{PREP}/{os.environ.get('SHAPES', 'shapes')}.pkl", "rb")); s = sites.loc[w]; hz = Terrain().horizon(s.la, s.lo)
    M, X, Y, V, RK = (d[c].to_numpy(float) for c in ("m", "x", "y", "LL_ROT_VEL", "rank")); V = np.clip(V, 0, 120)
    d["n"] = d.groupby(["day", "track"]).cumcount(); d["age"] = d.m-d.groupby(["day", "track"]).m.transform("min")
    d["prev"] = d.groupby(["day", "track"]).LL_ROT_VEL.shift(1)
    lo1 = np.searchsorted(M, M-60); ii = np.arange(len(M)); cs = np.r_[0, np.cumsum(np.clip(V, 0, 120))]
    d["busy"] = ii-lo1; d["busyv"] = (cs[ii]-cs[lo1])/np.maximum(ii-lo1, 1)      # the radar's last hour, before this look only
    p = d[d.u.notna() & (d["rank"] >= 5) & (d.age >= 10)].copy(); sp = np.hypot(p.u, p.v)*60/3.6    # m/s
    p["speed"] = sp; p = p[(sp >= 6) & (sp <= 40)]
    p["la"], p["lo"] = s.la, s.lo
    p["r0"] = np.hypot(p.x, p.y); p = p[p.r0.between(RMIN, RMAX)]
    if len(p) == 0: return None
    H = 75.                                      # minutes looked ahead
    x0, y0, u, v = (p[c].to_numpy(float) for c in ("x", "y", "u", "v")); rows = []
    def add(idx, tin, tout, fid, k, kind, c, g=None):
        q = p.iloc[idx].copy(); q["tin"], q["tout"], q["fid"], q["k"], q["kind"] = tin, tout, fid, k, kind
        te = tout+8; ex, ey = x0[idx]+u[idx]*te, y0[idx]+v[idx]*te; q["r1"] = np.hypot(ex, ey)
        # crossing point of the path closest to the middle: which side of the path is the middle on (+ = left)
        q["mid"] = ((c[0]-x0[idx])*-v[idx]+(c[1]-y0[idx])*u[idx])/np.hypot(u[idx], v[idx]) if c is not None else 0.
        az = lambda a, b: np.degrees(np.arctan2(a, b)).astype(int) % 360
        rr = lambda r: np.clip(r.astype(int)-1, 0, hz.shape[1]-1)
        q["block"] = np.maximum(hz[az(x0[idx], y0[idx]), rr(q.r0.to_numpy())], hz[az(ex, ey), rr(q.r1.to_numpy())])
        # is the later place behind the shape as seen from the radar?
        q["behind"] = shapely.intersects(shapely.linestrings(np.stack([np.zeros((len(ex), 2)), np.c_[ex, ey]], 1)), g) if g is not None else False
        q["ex"], q["ey"] = ex, ey; q["rmin"] = np.minimum(q.r0, q.r1)
        q = q[q.r1.between(RMIN, RMAX) & (q.block < .4)]
        if len(q) == 0: return
        q = q.sort_values("tin").groupby(["day", "track"]).head(1)       # each storm once per shape: the look closest before it
        q["rot"], q["rk"], q["side"] = outcome(M, X, Y, V, RK, *(q[c].to_numpy(float) for c in ("m", "x", "y", "u", "v", "tout")))
        if mode == "fake":      # what the same circle catches 35 km to either side of the path: other storms
            un, vn = (q.u/np.hypot(q.u, q.v)).to_numpy(), (q.v/np.hypot(q.u, q.v)).to_numpy(); B = []
            for sg in (-1, 1):
                ox, oy = -35*sg*vn, 35*sg*un; r = outcome(M, X, Y, V, RK, *(q[c].to_numpy(float) for c in ("m", "x", "y", "u", "v", "tout")), ox, oy)[0]
                B.append(np.where(np.hypot(q.ex+ox, q.ey+oy) <= RMAX, r, np.nan))
            q["bg"] = np.where(np.isnan(B[0]), B[1], np.where(np.isnan(B[1]), B[0], (B[0]+B[1])/2))
        rows.append(q)
    if mode == "any":
        rng = np.random.default_rng(sum(map(ord, w))); add_all = np.arange(len(p)); t = rng.uniform(5, 60, len(p))
        q = p.copy(); add(add_all, np.zeros(len(p)), t, "any", -1, "any", None)
    else:
        lines = shapely.linestrings(np.stack([np.c_[x0, y0], np.c_[x0+u*H, y0+v*H]], 1)); tree = shapely.STRtree(lines)
        for (ww, fid, k), (kind, g) in store.items():
            if ww != w or (k == 0) != (mode == "real"): continue
            i = tree.query(g, predicate="intersects")
            if len(i) == 0: continue
            cut = shapely.intersection(lines[i], g); pts, own = shapely.get_coordinates(cut, return_index=True)
            t = np.hypot(pts[:, 0]-x0[i][own], pts[:, 1]-y0[i][own])/np.hypot(u[i][own], v[i][own])
            tin = np.full(len(i), 1e9); tout = np.zeros(len(i)); np.minimum.at(tin, own, t); np.maximum.at(tout, own, t)
            ch = shapely.length(cut); ok = (tin > .01) & (tin <= 14) & (tout <= 60) & (ch >= MINCH[kind])
            if ok.any(): add(i[ok], tin[ok], tout[ok], fid, k, kind, (g.centroid.x, g.centroid.y), g)
    return pd.concat(rows) if rows else None
if __name__ == "__main__":
    which, mode = sys.argv[1:3]; _, sites = pickle.load(open(f"{PREP}/{os.environ.get('SHAPES', 'shapes')}.pkl", "rb"))
    S = pd.read_csv(f"{HERE}/shapes.csv"); ws = sorted(S.radar.unique())
    with Pool(4) as P: o = [x for x in P.imap_unordered(work, [(which, mode, w) for w in ws], chunksize=2) if x is not None]
    o = pd.concat(o).sort_values(["WSR_ID", "m", "fid"]).reset_index(drop=True); o.to_parquet(f"{PREP}/x-{which}-{mode}.parquet")
    print(which, mode, len(o), o.groupby("kind").agg(n=("m", "size"), days=("day", "nunique"), shapes=("fid", "nunique")).to_string())
