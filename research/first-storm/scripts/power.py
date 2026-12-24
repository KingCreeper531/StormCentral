"""Would the closed days be enough? Made-up storms on real HRRR soil maps, storms that wet the ground, two fakes that today's storm can't touch.
No real storm is used. usage: power.py scenario blocks repeats [error 0|1]"""
import sys, os; sys.path.insert(0, os.environ.get('FS_SCRIPTS', os.path.dirname(os.path.abspath(__file__))))
from lib import *; from days import build
import datetime as dt
name, NB, reps = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); err = int(sys.argv[4]) if len(sys.argv) > 4 else 1
R, big_amp = {'nothing': (1, 0), '1.25': (1.25, 0), 'weather': (1, .8), '1.25+weather': (1.25, .8)}[name]
D = [(r[0], r[1]) for r in build() if r[2] == 'open']; idx = {d: q for q, (d, _) in enumerate(D)}; blocks = sorted({b for _, b in D}); A = np.load(f'{RAW}/soil_open.npy', mmap_mode='r')
H, land = static(); land = land.copy(); land[:, LON < WEST] = False; ii, jj = np.nonzero(land); PER = 2291/594    # storms a day of the main group, as on the open days
def other(d, lag=0, yr=0): e = dt.datetime.strptime(d, '%Y%m%d')+dt.timedelta(lag); return idx.get(f'{e.year+yr}{e.month:02d}{e.day:02d}')
def fakes(d):
    a = [q for y in range(-5, 6) if y for l in (0, 1, -1, 2, -2, 3, -3) if (q := other(d, l, y)) is not None][:3]                       # same date, other years
    b = [q for l in range(-8, -25, -1) if (q := other(d, l)) is not None][:2]                                                       # a week or more before
    return a+[None]*(3-len(a)), b+[None]*(2-len(b))
FK = {d: fakes(d) for d, _ in D}
_big = {}
def big(d):                                                                       # where the weather is stormy for days: rain of the day before and the day after, very smooth
    if d not in _big:
        g, t = cached(d), cached(shift_day(d, 2))
        if g is None or t is None: _big[d] = None
        else: v = nd.gaussian_filter(np.log1p(g[2][::4, ::4].astype(np.float32))+np.log1p(t[2][::4, ::4].astype(np.float32)), 4.5); l = land[::4, ::4]; _big[d] = (v-v[l].mean())/v[l].std()
    return _big[d]
def rank(v, rng): return np.lexsort((rng.random(len(v)), v)).argsort()/(len(v)-1)-.5               # equal values in random order
yy, xx = np.mgrid[-4:5, -4:5]; STAMP = np.exp(-(yy**2+xx**2)/(2*1.8**2))*45       # soil a storm adds: 45 points in the middle, about 10 km wide
def run(rep):
    rng = np.random.default_rng(1000*rep+7); pick = rng.choice(len(blocks), NB, NB > len(blocks)); X, B = [], []
    for nb, b in enumerate(pick):
        M = np.zeros((NY, NX), np.float32)                                        # what made-up storms have wetted so far
        for d in [d for d, bl in D if bl == blocks[b]]:
            S = A[idx[d]]; bg = big(d); new = []
            if bg is not None and np.isfinite(S[250, 480]):
                for _ in range(rng.poisson(PER)):
                    k = rng.integers(len(ii)); y = ii[k]+rng.integers(-27, 28, 160); x = jj[k]+rng.integers(-34, 35, 160); o = (y >= 0) & (y < NY) & (x >= 0) & (x < NX); y, x = y[o], x[o]; o = land[y, x]; y, x = y[o][:61], x[o][:61]
                    if len(y) < 61: continue
                    s = np.minimum(S[y, x].astype(np.float32)+M[y, x], 100); true = rank(s, rng)
                    if err: true = rank(true/.29*.7+rng.normal(size=61)*.71, rng)      # HRRR's soil is no measurement: about 0.7 alike
                    u = np.log(R)/.75*true + big_amp*bg[y//4, x//4]; c = np.argmax(u+rng.gumbel(size=61)); y[[0, c]] = y[[c, 0]]; x[[0, c]] = x[[c, 0]]
                    if rng.random() < .72: new.append((y[0], x[0]))
                    if err: y[0] = np.clip(y[0]+round(rng.normal()*7/KY), 0, NY-1); x[0] = np.clip(x[0]+round(rng.normal()*7/4.4), 0, NX-1)      # seen about 10 km off
                    row = [rank(np.minimum(S[y, x].astype(np.float32)+M[y, x], 100), rng)]
                    for q in FK[d][0]+FK[d][1]: row.append(np.full(61, np.nan) if q is None else rank(A[q][y, x].astype(np.float32), rng))
                    X.append(row); B.append(nb)
            M *= .75
            for y, x in new:
                a, e, c, f = max(y-4, 0), min(y+5, NY), max(x-4, 0), min(x+5, NX); M[a:e, c:f] += STAMP[a-y+4:e-y+4, c-x+4:f-x+4]
    X = np.array(X); B = np.array(B); F = []
    def one(q):
        W = np.where(np.isfinite(X[:, q]), X[:, q], 0.); return fit(W[..., None], B, n=1000)                                 # no map: no information
    f = [one(q) for q in range(6)]; k = .75
    real = (f[0][0][0]*k, f[0][1][:, 0]*k); yr = (np.mean([a[0][0] for a in f[1:4]])*k, np.mean([a[1][:, 0] for a in f[1:4]], 0)*k); wk = (np.mean([a[0][0] for a in f[4:]])*k, np.mean([a[1][:, 0] for a in f[4:]], 0)*k)
    o = [len(X)]
    for b, r in (real, yr, wk, (real[0]-yr[0], real[1]-yr[1]), (real[0]-wk[0], real[1]-wk[1])): lo, hi = ci(r); o += [b, lo, hi]
    return o
if __name__ == '__main__':
    r = np.array([run(i) for i in range(reps)]); r = r[:, None] if r.ndim == 1 else r
    e = lambda c: np.exp(r[:, c]).mean(); hit = lambda c: (r[:, c] > 0).mean(); w = lambda c: np.exp((r[:, c+1]-r[:, c-0])/2).mean()
    print(f"{name} blocks {NB} err {err} runs {reps} storms {r[:,0].mean():.0f} | real {e(1):.2f} found {hit(2):.2f} | other years {e(4):.2f} | week before {e(7):.2f} | real/other years {e(10):.2f} found {hit(11):.2f} | real/week before {e(13):.2f} found {hit(14):.2f} | yes (real and both divided) {((r[:,2]>0)&(r[:,11]>0)&(r[:,14]>0)).mean():.2f}", flush=True)
