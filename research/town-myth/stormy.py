"""Is there a real storm beside the rotation? A cell of 45 dBZ or more in any radar's cell list, within 15 km and 5 minutes."""
from common import *
from scipy.spatial import cKDTree
KM = 111.195
def stormy(which, t, lat, lon):
    """t: timestamps. One year at a time."""
    out = np.zeros(len(t), bool); t = pd.Series(np.asarray(t)); m = ((t-EPOCH).dt.total_seconds()/60).to_numpy(); lat, lon = np.asarray(lat), np.asarray(lon); y = t.dt.year.to_numpy()
    for yr in np.unique(y):
        f = f"{PREP}/{which}-cells-{yr}.parquet"
        if not os.path.exists(f): raise SystemExit(f"cells of {yr} missing")
        c = pd.read_parquet(f, columns=["m", "LAT", "LON"]); c = c[c.LON.between(-127, -65)]; i = np.flatnonzero(y == yr)
        P = lambda m, a, o: np.c_[m*3., a*KM, o*KM*np.cos(np.radians(37))]      # rough box first, exact check below
        T = cKDTree(P(c.m.to_numpy(), c.LAT.to_numpy(), c.LON.to_numpy())); cm, ca, co = c.m.to_numpy(), c.LAT.to_numpy(), c.LON.to_numpy()
        for j in range(0, len(i), 5000):
            k = i[j:j+5000]; hit = T.query_ball_point(P(m[k], lat[k], lon[k]), 25., workers=4)
            for q, h in zip(k, hit):
                if h: h = np.asarray(h); out[q] = ((np.abs(cm[h]-m[q]) <= 5) & (np.hypot((ca[h]-lat[q])*KM, (co[h]-lon[q])*KM*np.cos(np.radians(lat[q]))) <= 15)).any()
    return out
