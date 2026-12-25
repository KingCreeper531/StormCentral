"""What limits the next hour more, movement or growth and decay? (NEXT.md, 1)

    limits.py check <data folder>                 a made-up truth with a known cause
    limits.py run <set> <data folder> <out folder> <hours>
    limits.py spots <data folder>                 how much the size of chance's patches matters
    limits.py report <set> <out folder>

Each correction is found the same way: try many values everywhere, look at the
error around each place through a Gaussian window, and keep the best value
there. Movement tries shifts, growth tries numbers added to the log odds.
"""
import os, sys
for v in ("ONE_CORE", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"): os.environ.setdefault(v, "1")
from concurrent.futures import ProcessPoolExecutor
import cv2, numpy as np
import learned as L, methods as M

WINDOWS = {"25 km": 25, "50 km": 50, "100 km": 100}  # standard deviation
LEVELS = (20, 35)
REACH, STEP = 40, 4.4  # km; the search is done on cells of 0.04 degrees
RAISE = np.arange(-5, 5.01, 0.5)
COARSE = 8  # the window works on squares of 8 x 8 of those
KINDS = ["as it is", "motion afterwards", "growth, 200 km squares"] + [f"{k}, {w}" for w in WINDOWS for k in ("movement", "growth", "both")]

def odds(p): p = np.clip(p, 1e-4, 1 - 1e-4); return np.log(p / (1 - p))
def chance(z): return 1 / (1 + np.exp(-z))
def half(a): return cv2.resize(a.astype(np.float32), (M.W // 2, M.H // 2), interpolation=cv2.INTER_AREA)

def error(z, y, ok): return (np.logaddexp(0, z) - y * z) * ok

class Search:
    """The error of every tried value, on squares; from it the best value for any window."""
    def __init__(self, values): self.values, self.maps = values, []
    def add(self, err): self.maps.append(cv2.resize(err, (err.shape[1] // COARSE, err.shape[0] // COARSE), interpolation=cv2.INTER_AREA))
    def best(self, km):
        """(values per place, on the full grid). No error to win: the value 0, which has to be beaten."""
        s = km / (2.2 * 2 * COARSE)
        m = np.stack([cv2.GaussianBlur(x, (0, 0), s, borderType=cv2.BORDER_CONSTANT) for x in self.maps])
        v = np.asarray(self.values, np.float32).reshape(len(m), -1); zero = int(np.argmin(np.abs(v).sum(1)))
        m[zero] -= 1e-7 + 1e-3 * m[zero]
        pick = v[m.argmin(0)]
        out = []
        for i in range(v.shape[1]):
            f = cv2.GaussianBlur(pick[..., i], (0, 0), max(s / 2, 0.5), borderType=cv2.BORDER_REPLICATE)
            n = 2 * COARSE  # squares to cells
            big = cv2.resize(f, (f.shape[1] * n, f.shape[0] * n), interpolation=cv2.INTER_LINEAR)
            out.append(cv2.copyMakeBorder(big, 0, max(0, M.H - big.shape[0]), 0, max(0, M.W - big.shape[1]), cv2.BORDER_REPLICATE)[:M.H, :M.W])
        return np.stack(out)

GX, GY = np.meshgrid(np.arange(M.W, dtype=np.float32), np.arange(M.H, dtype=np.float32))
def shifted(a, d): return cv2.remap(a, GX - d[0], GY - d[1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

SHIFTS = [(x, y) for y in range(-9, 10) for x in range(-11, 12) if (x * 3.5) ** 2 + (y * 4.4) ** 2 <= REACH ** 2]  # in cells of 0.04 degrees

def corrections(p, y, ok):
    """Pairs of a kind and [chances at 20, at 35], one after the other, for one lead. p, y: per threshold; ok: where it's known."""
    ph, yh, okh = [half(a) for a in p], [half(a) for a in y], (half(ok) > 0.99).astype(np.float32)
    zh = [odds(a) for a in ph]
    size = [max(error(z, t, okh).mean(), 1e-6) for z, t in zip(zh, yh)]  # both thresholds count the same
    move = Search([(2 * x, 2 * y_) for x, y_ in SHIFTS])
    h, w = zh[0].shape
    # error() of shifted odds, with everything that doesn't depend on the shift worked out once
    soft, own = sum(np.logaddexp(0, z) / s for z, s in zip(zh, size)).astype(np.float32), [(a * okh / s).astype(np.float32) for a, s in zip(yh, size)]
    for x, y_ in SHIFTS:
        t = np.float32([[1, 0, x], [0, 1, y_]])
        go = lambda a: cv2.warpAffine(a, t, (w, h), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
        e = cv2.multiply(go(soft), okh)
        for z, a in zip(zh, own): e = cv2.subtract(e, cv2.multiply(go(z), a))
        move.add(e)
    def grow(zs):
        out = []
        for z, a in zip(zs, yh):
            g = Search(RAISE)
            for b in RAISE: g.add(error(z + np.float32(b), a, okh))
            out.append(g)
        return out
    raise_ = lambda q, b: chance(odds(q) + b)
    plain = grow(zh); yield "growth, 200 km squares", [raise_(q, g.best(200)[0]) for q, g in zip(p, plain)]
    for name, km in WINDOWS.items():
        d = move.best(km)
        moved = [shifted(q, d) for q in p]
        yield f"movement, {name}", moved
        yield f"growth, {name}", [raise_(q, g.best(km)[0]) for q, g in zip(p, plain)]
        yield f"both, {name}", [raise_(q, g.best(km)[0]) for q, g in zip(moved, grow([odds(half(q)) for q in moved]))]

def afterwards(s, out):
    """The chances carried with the motion that came: Lucas-Kanade on the pairs of later scans, one after the other."""
    import torch, net as N
    scans = {0: s.past[0]}
    for l in (10, 20, 30, 40, 50, 60):
        q = s.truth(l)
        if q is None: return None
        scans[l] = np.where(q == 255, 0, q)
    flows = {b: L.whole(M.lucas_kanade_coarse(np.stack([scans[a], scans[b]]).astype(np.float32) / 2)) for a, b in zip((0, 10, 20, 30, 40, 50), (10, 20, 30, 40, 50, 60))}
    at = {}
    home = N.coords(224, 448)
    for lead in N.LEADS:
        # Back in time from the lead to now, each stretch with its own motion.
        place, t = home.clone(), lead
        while t > 0:
            a = (t - 1) // 10 * 10; f = flows[a + 10] / 8; k = (t - a) / 10
            step = N.pick(f, place, pad="border") * k
            step = N.pick(f, place - step / 2, pad="border") * k
            place = place - step; t = a
        at[lead] = torch.nn.functional.interpolate(place - home, scale_factor=8, mode="bilinear", align_corners=False) * 8 + N.coords(1792, 3584)
    return L.carried(out, at)

def drawn(p, ok, seed, spot=4):
    """A truth in which the chances are exactly right: what's missed is chance alone. `spot`: how large its patches are (standard deviation in cells; 4 gives some 20 km)."""
    from scipy.special import ndtri
    noise = cv2.GaussianBlur(np.random.default_rng(seed).standard_normal((M.H, M.W)).astype(np.float32), (0, 0), spot); noise /= noise.std()
    return [(noise < ndtri(np.clip(q, 1e-6, 1 - 1e-6))) & ok for q in p]

def count(p, y, ok, calm):
    """(near a storm at the start or not, all and came, 1001 steps)"""
    u = L.fine(p); r = np.zeros((2, 2, 1001), np.int64)
    for i, m in enumerate((ok & ~calm, ok & calm)):
        r[i] = [np.bincount(u[m], minlength=1001), np.bincount(u[m & y], minlength=1001)]
    return r

_net = {}
def one(job):
    root, out, day, hour = job; path = f"{out}/{day}_{hour:02}.npz"
    if os.path.exists(path): return
    import net as N
    from score import near, yes
    s = M.Start(root, day, hour)
    if not s.ok: return f"{day} {hour}: a scan is missing"
    if "a" not in _net: _net["a"] = L.raw(os.environ.get("NET", f"{L.STORE}/net_a.pt"))
    raw, flow = _net["a"](s)
    base, after = L.carried(raw, N.trace(flow, N.LEADS)), afterwards(s, raw)
    del raw
    if after is None: return f"{day} {hour}: a later scan is missing"
    calm = ~near(yes(s.past[0], 35), 20); res = {}
    for l in M.SCORED:
        q = s.truth(l); ok = s.covered & (q != 255); y = [(q >= 2 * t) & ok for t in LEVELS]
        def all_kinds(y, after):
            tell = lambda p: np.stack([count(p[i], y[i], ok, calm) for i in range(2)])
            r = {"as it is": tell(base[l][:2]), "motion afterwards": tell(after), **{k: tell(p) for k, p in corrections(base[l][:2], y, ok)}}
            return np.stack([r[k] for k in KINDS])
        res[str(l)] = all_kinds(y, after[l][:2])
        if l in (30, 60): res[f"chance_{l}"] = all_kinds(drawn(base[l][:2], ok, int(day) * 100 + hour), base[l][:2])
    np.savez_compressed(path + ".tmp.npz", **res); os.replace(path + ".tmp.npz", path)

P = (np.arange(1001) / 1000) ** 2

def anew(n):
    """Squared error per day after counting the chances anew on the other half of the days. n: (days, 2, 1001)."""
    from scipy.optimize import isotonic_regression
    e = np.zeros(len(n)); even = np.arange(len(n)) % 2 == 0
    for test in (even, ~even):
        a, y = n[~test].sum(0).astype(float)
        p = isotonic_regression(y / np.maximum(a, 1), weights=np.maximum(a, 1e-6)).x
        e[test] = (n[test, 1] * (1 - p) ** 2 + (n[test, 0] - n[test, 1]) * p ** 2).sum(-1)
    return e

def report(which, out):
    from days import SETS
    from report import show
    days = [d for d in SETS[which] if any(f.startswith(d + "_") for f in os.listdir(out))]
    cols = [str(l) for l in M.SCORED] + ["chance_30", "chance_60"]
    tab = {c: np.zeros((len(days), len(KINDS), 2, 2, 2, 1001)) for c in cols}; starts = 0
    for f in sorted(os.listdir(out)):
        if ".tmp" in f or not f.endswith(".npz"): continue
        r = np.load(f"{out}/{f}"); starts += 1
        for c in cols: tab[c][days.index(f[:8])] += r[c]
    rng = np.random.default_rng(1); w = np.stack([np.bincount(rng.choice(len(days), len(days)), minlength=len(days)) for _ in range(2000)])
    print(f"{len(days)} days, {starts} starts\n\nBy how many percent the Brier score falls when that piece of the truth is known. \"By chance\": the same with a made-up truth in which the chances are exactly right.")
    minus = lambda a, b: (a[0] - b[0], a[1] - b[1])
    for g, where in ((slice(None), "everywhere"), (slice(1, 2), "only more than 40 km from any 35 dBZ at the start")):
        for i, t in enumerate(LEVELS):
            print(f"\n**{t} dBZ, {where}**\n\n| | " + " | ".join(f"{45 if l == 44 else l} min" for l in M.SCORED) + " | by chance, 30 min | by chance, 60 min |\n|" + " --- |" * 8)
            errs = {(k, c): anew(tab[c][:, j, i, g].sum(1)) for j, k in enumerate(KINDS) for c in cols}
            fall = {(k, c): (100 * (1 - errs[k, c].sum() / errs["as it is", c].sum()), 100 * (1 - (w @ errs[k, c]) / (w @ errs["as it is", c]))) for k in KINDS for c in cols}
            for k in KINDS[1:]: print(f"| {k} | " + " | ".join(show(fall[k, c], 1) for c in cols) + " |")
            for name in WINDOWS:
                d = {c: minus(fall[f"growth, {name}", c], fall[f"movement, {name}", c]) for c in cols}
                print(f"| growth minus movement, {name} | " + " | ".join(show(d[c], 1) for c in cols) + " |")
                print(f"| the same, less chance | | | {show(minus(d['30'], d['chance_30']), 1)} | | {show(minus(d['60'], d['chance_60']), 1)} | | |")

def spots(job):
    """How much chance alone gives depends on how large its patches are: the squared errors at 60 minutes for one start."""
    import net as N
    root, day, hour = job; s = M.Start(root, day, hour); q = s.truth(60)
    if not s.ok or q is None: return None
    if "a" not in _net: _net["a"] = L.raw(f"{L.STORE}/net_a.pt")
    raw, flow = _net["a"](s); p = L.carried(raw, N.trace(flow, N.LEADS))[60][:2]; del raw
    ok = s.covered & (q != 255); out = []
    for y in ([(q >= 2 * t) & ok for t in LEVELS], *(drawn(p, ok, int(day) * 100 + hour, k) for k in (1, 2, 4))):
        wrong = lambda v: [float((((a - b) ** 2) * ok).sum()) for a, b in zip(v, y)]
        r = {"as it is": wrong(p), **{k: wrong(v) for k, v in corrections(p, y, ok) if "50 km" in k}}
        # how ragged it is: cells at an edge, per cell with echo
        out.append([r[k] for k in ("as it is", "movement, 50 km", "growth, 50 km")] + [[float((a[:, 1:] != a[:, :-1]).sum()) for a in y], [float(a.sum()) for a in y]])
    return np.array(out)

def check(root):
    """Truths drawn from the network's own chances, so that the cause of every miss is known."""
    from days import SETS
    import net as N
    fit = lambda p, y, ok: {k: [float((((q - a) ** 2) * ok).sum()) for q, a in zip(v, y)] for k, v in {"as it is": p, **dict(corrections(p, y, ok))}.items()}
    for day, hour in (("20250528", 22), ("20251001", 13)):
        s = M.Start(root, day, hour); raw, flow = L.raw(f"{L.STORE}/net_a.pt")(s)
        p = L.carried(raw, N.trace(flow, N.LEADS))[60][:2]; ok = s.covered
        rng = np.random.default_rng(3)
        noise = cv2.GaussianBlur(rng.standard_normal((M.H, M.W)).astype(np.float32), (0, 0), 4); noise /= noise.std()
        from scipy.stats import norm
        u = norm.cdf(noise).astype(np.float32)
        slow = lambda: (lambda a: a / a.std())(cv2.GaussianBlur(rng.standard_normal((M.H // 10, M.W // 10)).astype(np.float32), (0, 0), 7))
        big = lambda a: cv2.resize(a, (M.W, M.H), interpolation=cv2.INTER_LINEAR)
        d = np.stack([big(slow()), big(slow())]) * 8; b = big(slow()) * 1.5
        causes = {"chance alone": [u < q for q in p], "moved": [u < shifted(q, d) for q in p], "grown or shrunk": [u < chance(odds(q) + b) for q in p]}
        for c, y in causes.items():
            r = fit(p, [a & ok for a in y], ok)
            print(f"{day} {hour}:30, {c}: " + "; ".join(f"{k} " + "/".join(f"{100 * (1 - v[i] / r['as it is'][i]):.0f}" for i in range(2)) for k, v in r.items() if k != "as it is"), flush=True)

if __name__ == "__main__":
    what = sys.argv[1]
    if what == "check": check(sys.argv[2])
    elif what == "spots":
        from days import CHOOSE
        with ProcessPoolExecutor(int(os.environ.get("PROCS", 3))) as p: r = sum(a for a in p.map(spots, [(sys.argv[2], d, 1 + 3 * ((5 * i) % 8)) for i, d in enumerate(CHOOSE)]) if a is not None)
        for name, a in zip(("what came", "chance, spots of 1", "of 2", "of 4 cells"), r):
            print(f"{name}: " + "; ".join(f"{t} dBZ movement {100 * (1 - a[1, i] / a[0, i]):.1f}, growth {100 * (1 - a[2, i] / a[0, i]):.1f}, edges per cell {a[3, i] / a[4, i]:.2f}" for i, t in enumerate(LEVELS)))
    elif what == "report": report(*sys.argv[2:4])
    else:
        from days import SETS
        which, root, out, hours = sys.argv[2:6]; os.makedirs(out, exist_ok=True)
        jobs = [(root, out, d, int(h)) for h in hours.split(",") for d in SETS[which]]
        with ProcessPoolExecutor(int(os.environ.get("PROCS", 4))) as p:
            for i, r in enumerate(p.map(one, jobs)):
                if r: print(r, flush=True)
                if i % 20 == 0: print(i, "of", len(jobs), flush=True)
        print("done")
