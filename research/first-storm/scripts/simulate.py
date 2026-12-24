"""Made-up storms on real rain maps: does the calculation find what was put in? No real storm is used here.
usage: simulate.py scenario events_per_day repeats"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *; from days import build
name, per, reps = sys.argv[1], float(sys.argv[2]), int(sys.argv[3])
S = {'nothing': (0, 0, 0), 'wet1.10': (np.log(1.10), 0, 0), 'wet1.25': (np.log(1.25), 0, 0), 'edge1.25': (0, np.log(1.25), 0), 'weatheronly': (0, 0, .8)}
bw, be, bs = S[name]; days = [(r[0], r[1]) for r in build() if r[2] == 'open']
H, land = static(); land = land.copy(); land[:, LON < WEST] = False; ii, jj = np.nonzero(land)
mm = nd.gaussian_filter
for rep in range(reps):
    rng = np.random.default_rng(100+rep); Y, T, V, B = [], [], [], []
    for d, bl in days:
        nz = np.exp(mm(rng.normal(size=(NY, NX)), 3)*10.6*.4)
        g, tr, t, mv = cached(d), None, cached(shift_day(d, 2)), None
        if g is None or t is None: continue
        rr = g[2].astype(np.float32)*nz; tr = (np.where(g[0] == 3, 3, np.where(rr >= 5, 2, 0)), g[1])   # the storm feels the true rain, we see a wrong one
        t2 = t[2].astype(np.float32)
        big = mm(np.log1p(g[2].astype(np.float32)) + np.log1p(t2), 18); big = (big-big[land].mean())/big[land].std()
        for _ in range(rng.poisson(per)):
            k = rng.integers(len(ii)); y = ii[k] + rng.integers(-27, 28, 160); x = jj[k] + rng.integers(-34, 35, 160)
            o = (y >= 0) & (y < NY) & (x >= 0) & (x < NX); y, x = y[o], x[o]; o = land[y, x]; y, x = y[o][:61], x[o][:61]
            if len(y) < 61: continue
            u = bw*(tr[0][y, x] == 2) + be*(tr[1][y, x] <= 15) + bs*big[y, x]
            c = np.argmax(u + rng.gumbel(size=61)); y[[0, c]] = y[[c, 0]]; x[[0, c]] = x[[c, 0]]
            y[0] = np.clip(y[0] + round(rng.normal()*10/KY), 0, NY-1); x[0] = np.clip(x[0] + round(rng.normal()*10/4.4), 0, NX-1)  # storm seen 10 km off
            s = np.clip(x + 50, 0, NX-1)                                   # map moved about 220 km
            Y.append(design(g[0][y, x], g[1][y, x])); T.append(design(t[0][y, x], t[1][y, x])); V.append(design(g[0][y, s], g[1][y, s])); B.append(bl)
    Y, T, V, B = np.array(Y), np.array(T), np.array(V), np.array(B)
    b = [fit(A[..., :3] if q == 0 else A, B) for A in (Y, T, V) for q in (0, 3)]
    E = [(b[i][0][q], b[i][1][:, q]) for i, q in zip(range(6), (0, 3)*3)]; E += [(E[0][0]-E[2][0], E[0][1]-E[2][1]), (E[1][0]-E[3][0], E[1][1]-E[3][1])]
    print(name, rep, 'storms', len(Y), ' '.join(f'{n} {np.exp(v):.2f}({np.exp(ci(w)[0]):.2f}-{np.exp(ci(w)[1]):.2f})' for n, (v, w) in zip(('wet', 'edge', 'wetTom', 'edgeTom', 'wetMoved', 'edgeMoved', 'wet/Tom', 'edge/Tom'), E)), flush=True)
