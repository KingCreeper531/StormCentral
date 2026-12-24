"""Shared pieces: rain maps, wet/dry classes, distance to the wet-dry edge, the matched comparison, ranges."""
import datetime as dt, functools, os
import numpy as np
from scipy import ndimage as nd
NY, NX = 500, 960
LAT = np.arange(NY)*-.05 + 49.975; LON = np.arange(NX)*.05 - 114.975
KY = 5.56
RAW = os.environ.get('FS_RAW', 'raw')
WEST = -105.                                      # the main area is everything east of this
def guard(g, done=None):
    """closed days stay closed until somebody writes OPEN_CLOSED_DAYS.txt (who said so, when, why) next to PLAN.md; no numbers from a part of them"""
    if g != 'closed': return
    if not os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'OPEN_CLOSED_DAYS.txt')): raise SystemExit('The closed days are closed. See PLAN.md.')
    if done is not None and done < 324: raise SystemExit(f'Only {done} of 324 closed days are there: no numbers from a part of them.')
def shift_day(d, k): return (dt.datetime.strptime(d, '%Y%m%d') + dt.timedelta(k)).strftime('%Y%m%d')
def static():
    z = np.load(f'{RAW}/static.npz'); return z['f0_HGT_surface'].astype(np.float32), z['f0_LAND_surface'] > 0
def dist(i, j, I, J):
    return np.hypot((I-i)*KY, (J-j)*KY*np.cos(np.radians(LAT[i])))
@functools.lru_cache(8)
def rainfile(d):
    p = f'{RAW}/rain/rain_{d}.npz'
    if not os.path.exists(p): return None
    z = np.load(p)
    if 'r24' not in z or 'r06' not in z: return None
    a, n = (np.nan_to_num(z[k].astype(np.float32)) for k in ('r24', 'r06'))
    return a, n
def clean(m, n=16):
    """drop wet patches and dry holes smaller than n cells (about 400 km2, 20 km across)"""
    for _ in range(2):
        l, k = nd.label(m); s = np.bincount(l.ravel()); s[0] = 10**9; m = ~(m & (s[l] >= n))
    return m
_mm = {}
def cached(d):
    """ground(d) from the prepared store (prepare.py)"""
    if not _mm:
        ds = open(f'{RAW}/ground.txt').read().split(); _mm['i'] = {x: i for i, x in enumerate(ds)}
        for n, t in (('c', np.int8), ('e', np.uint8), ('r', np.float16)): _mm[n] = np.memmap(f'{RAW}/ground_{n}.bin', t, 'r', shape=(len(ds), NY, NX))
    i = _mm['i'].get(d)
    return None if i is None or _mm['c'][i, 0, 0] < 0 else (_mm['c'][i], _mm['e'][i], _mm['r'][i])
def ground(d, noise=None, wetmm=5.):
    """classes on the grid: wet 0 dry(<1 mm) 1 between 2 wet(>=5) 3 rain after 06 UTC;  edge distance in km"""
    f = rainfile(d)
    if f is None: return None
    a, n = f
    if noise is not None: a = a*noise; n = n*noise
    r = nd.uniform_filter(np.maximum(a-n, 0), 3); n = nd.uniform_filter(n, 3); t = nd.uniform_filter(a, 3)
    c = np.where(n >= 1, 3, np.where(r >= wetmm, 2, np.where(r >= 1, 1, 0))).astype(np.int8)
    m = clean(t >= wetmm); s = (KY, KY*np.cos(np.radians(37.)))
    e = np.where(m, nd.distance_transform_edt(m, s), nd.distance_transform_edt(~m, s)) if m.any() and not m.all() else np.full(m.shape, 999.)
    return c, e.astype(np.float32), r
def design(c, e=None):
    x = [c == 2, c == 1, c == 3]
    if e is not None: x += [e <= 15, (e > 15) & (e <= 30)]
    return np.stack(x, -1).astype(np.float64)
def clogit(X, w=None, b=None, ridge=1e-4, it=12):
    """X [events, places, k]; place 0 is where the storm formed; NaN rows of places are left out. Returns coefficients."""
    ok = np.isfinite(X).all(-1); X = np.where(ok[..., None], X, 0.); keep = ok[:, 0]
    w = (np.ones(len(X)) if w is None else w)*keep
    b = np.zeros(X.shape[2]) if b is None else b.copy(); u = w > 0; X, ok, w = X[u], ok[u], w[u]
    for _ in range(it):
        q = X@b; q[~ok] = -np.inf; q -= q.max(1, keepdims=True); p = np.exp(q); p /= p.sum(1, keepdims=True)
        m = np.einsum('ij,ijk->ik', p, X); g = w@(X[:, 0]-m) - ridge*b
        H = np.einsum('ijk,ijl->kl', X*(p*w[:, None])[..., None], X) - (m*w[:, None]).T@m + ridge*np.eye(len(b))
        s = np.linalg.solve(H, g); b += np.clip(s, -1, 1)
        if np.abs(s).max() < 1e-5: break
    return b
def fit(X, block, n=1000, seed=1, ridge=1e-4):
    """coefficients and n redraws of whole blocks (one Newton step from the full fit, per block pieces kept).
    The same seed gives the same redraws, so differences between two fits can be ranged too."""
    b = clogit(X, ridge=ridge); u, k = np.unique(block, return_inverse=True); K = len(b)
    ok = np.isfinite(X).all(-1); ok[~ok[:, 0]] = True                  # no map at the storm's own place: the storm counts nothing
    keep = np.isfinite(X[:, 0]).all(-1).astype(float); Z = np.where(ok[..., None], np.nan_to_num(X), 0.)
    q = Z@b; q[~ok] = -np.inf; q -= q.max(1, keepdims=True); p = np.exp(q); p /= p.sum(1, keepdims=True); p *= keep[:, None]
    m = np.einsum('ij,ijk->ik', p, Z); g = Z[:, 0]*keep[:, None]-m
    G = np.zeros((len(u), K)); np.add.at(G, k, g); A = np.zeros((len(u), K, K))
    for i in range(len(u)):
        j = k == i; A[i] = np.einsum('ijk,ijl->kl', Z[j]*p[j][..., None], Z[j]) - m[j].T@m[j]
    rng = np.random.default_rng(seed); W = rng.multinomial(len(u), np.ones(len(u))/len(u), n).astype(float)
    B = b + np.linalg.solve(np.einsum('ri,ikl->rkl', W, A) + ridge*np.eye(K), (W@G)[..., None])[..., 0]
    assert np.isfinite(B).all(); return b, B
def ci(b, a=.05): return np.nanquantile(b, [a/2, 1-a/2], axis=0)
