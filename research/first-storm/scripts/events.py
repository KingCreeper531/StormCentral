"""First storms of a day from the shrunken radar, and the places they are compared with.
usage: events.py open|closed   ->  RAW/events_<group>.npz"""
import json, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
from lib import *; from days import build
NP = 60
def disc(km, lat=38.):
    a = int(km/KY)+1; c = KY*np.cos(np.radians(lat)); b = int(km/c)+1; y, x = np.mgrid[-a:a+1, -b:b+1]; return np.hypot(y*KY, x*c) <= km
def near(m, km):
    """cells with something of m within km (exact, through the distance)"""
    return nd.distance_transform_edt(~m, (KY, KY*np.cos(np.radians(38.)))) <= km if m.any() else np.zeros_like(m)
def cluster(m): return nd.label(m, np.ones((3, 3)))
def find(mx, ct, ok, minutes, ref=35, quiet=80., grow=40):
    """first echoes: >=ref dBZ at -10C over >=4 km2, nothing >=ref within `quiet` km in any scan since 12 UTC,
    still there in the next scan and >=grow dBZ within 25 km in the 30 minutes after"""
    seen = np.zeros((NY, NX), bool); T = np.nonzero(ok)[0]; out = []; masks = {}
    for n, t in enumerate(T):
        a = mx[t] >= ref
        if minutes[t] >= 16*60 and a.any():
            blocked = near(seen, quiet); l, k = cluster(a & ~blocked)
            if k:
                s = nd.sum(ct[t], l, range(1, k+1)); pk = nd.maximum_position(mx[t], l, range(1, k+1)); v = nd.maximum(mx[t], l, range(1, k+1))
                got = []
                for q in np.argsort(-np.asarray(v, float)):
                    i, j = pk[q]
                    if s[q] < 4 or any(dist(i, j, u, w) < quiet for u, w in got): continue
                    fut = [f for f in T[n+1:n+4] if minutes[f]-minutes[t] <= 30]
                    if len(fut) < 2: continue
                    w = np.s_[max(i-5, 0):min(i+6, NY), max(j-6, 0):min(j+7, NX)]; D = dist(i, j, *np.mgrid[w])
                    if (mx[fut[0]][w][D <= 15] >= ref).any() and max(mx[f][w][D <= 25].max() for f in fut) >= grow: got.append((i, j)); out.append((t, i, j, int(v[q])))
                if got: masks[t] = blocked | near(a, 0)
        seen |= a
    return out, masks
def day(job):
    d, bl, grp = job; p = f'{RAW}/{grp}/radar_{d}.npz'
    if not os.path.exists(p): return []
    z = np.load(p); mx, ct, ok, miss, mi = (z[k] for k in ('mx', 'ct', 'ok', 'miss', 'minutes'))
    if ok[mi >= 960].mean() < .9 or ok[mi < 960].sum() < 6: return []
    H, land = static(); good = nd.uniform_filter(land.astype(np.float32), 5) > .99; good &= miss == 0; good[:, LON < WEST] = False
    ev, masks = find(mx, ct, ok, mi); rng = np.random.default_rng(int(d)); res = []
    for t, i, j, v in ev:
        lst = mi[t]/60 + LON[j]/15
        if not good[i, j] or not 11 <= lst < 19: continue
        for again in range(1 + ('FS_RANDOM' in os.environ)):            # the test: a random place nearby plays the storm and gets its own rivals
         w = np.s_[max(i-27, 0):min(i+28, NY), max(j-36, 0):min(j+37, NX)]; I, J = np.mgrid[w]; D = dist(i, j, I, J)
         c = np.nonzero((D >= 25) & (D <= 150) & good[w] & ~masks[t][w])
         if len(c[0]) < 200: break
         if 'FS_RANDOM' in os.environ and not again: q = rng.integers(len(c[0])); i, j = I[c][q], J[c][q]
        if len(c[0]) < 200: continue
        k = rng.choice(len(c[0]), NP, False)
        res.append((int(d), bl, mi[t], lst, v, np.r_[i, I[c][k]], np.r_[j, J[c][k]]))
    return res
if __name__ == '__main__':
    g = sys.argv[1]; guard(g); jobs = [(r[0], r[1], g) for r in build() if r[2] == g]
    with Pool(int(sys.argv[2]) if len(sys.argv) > 2 else 4) as p: E = sum(p.map(day, jobs, 4), [])
    n = lambda q, t: np.array([e[q] for e in E], t)
    g += 'rand'*('FS_RANDOM' in os.environ)
    np.savez_compressed(f'{RAW}/events_{g}.npz', day=n(0, int), block=n(1, 'U7'), minute=n(2, float), lst=n(3, float), dbz=n(4, int), i=n(5, np.int16), j=n(6, np.int16))
    print(len(E), 'first storms on', len(set(e[0] for e in E)), 'days')
