"""How wrong is a tornado made from one photo? Made-up tornadoes whose shape is known, "photographed" from one, two and three
sides, rebuilt by the same rules as the real one, and compared with the truth. python3 how_wrong.py [scenes]"""
import json, sys
import numpy as np
N = int(sys.argv[1]) if len(sys.argv) > 1 else 2000
rng = np.random.default_rng(1995); Z = np.linspace(0, 1, 40); TH = np.radians(np.arange(0, 360, 5)); AZ = np.radians(np.arange(0, 180, 10))
def truth():
    H = rng.uniform(400, 1200); foot, top = rng.uniform(30, 250), rng.uniform(1.0, 3.0); R = foot / 2 * (1 + (top - 1) * Z ** rng.uniform(1, 3))
    ax = np.zeros((2, 40))
    lean, way = np.tan(np.radians(abs(rng.normal(0, 13)))), rng.uniform(0, 2 * np.pi); ax += np.outer([np.cos(way), np.sin(way)], Z * H * lean)
    for k in (1, 2): ax += np.outer(rng.normal(0, .035 / k, 2), H * np.sin(np.pi * k * Z)) # bent
    e, phi, tw = abs(rng.normal(0, .13)), rng.uniform(0, np.pi), rng.uniform(-1, 1) # oval, and turning with height
    r = R[:, None] * (1 + e * np.cos(2 * (TH[None] - phi - tw * Z[:, None])))
    for m in range(3, 7): r += R[:, None] * rng.normal(0, .025) * np.cos(m * TH[None] + rng.uniform(0, 6) + rng.uniform(-3, 3) * Z[:, None]) # lumps
    return H, ax, r
def seen(ax, r, a): # left and right edge as seen from direction a (across the line of sight)
    q = ax.T @ np.array([np.cos(a), np.sin(a)]); s = r * np.cos(TH[None] - a); return q + s.min(1), q + s.max(1)
def photo(H, ax, r, a, scale):
    l, g = seen(ax, r, a); w = (g - l).mean(); k = np.exp(rng.normal(0, scale)); return (l + rng.normal(0, .03 * w, 40)) * k, (g + rng.normal(0, .03 * w, 40)) * k # edges read to 3% of the width, size known to `scale`
def rebuild(views, angles):
    U = np.array([[np.cos(a), np.sin(a)] for a in angles]); mid = np.array([(l + g) / 2 for l, g in views]); half = np.array([(g - l) / 2 for l, g in views])
    ax = np.linalg.pinv(U) @ mid # one view: straight up and down in depth, for nothing tells
    if len(views) == 1: r = np.repeat(half[0][:, None], len(TH), 1)
    else: # an oval that has those widths: half width^2 = p + q cos 2a + s sin 2a
        A = np.array([[1, np.cos(2 * a), np.sin(2 * a)] for a in angles]); g = np.array([1, .35, .35]); c = g[:, None] * (np.linalg.pinv(A * g) @ half ** 2); # two widths leave the oval open: rather round than not
        p, q, s = c; m = np.hypot(q, s); m = np.minimum(m, .8 * p); f = np.arctan2(s, q) / 2
        a2, b2 = p + m, p - m; r = np.sqrt((a2 * b2)[:, None] / (b2[:, None] * np.cos(TH[None] - f[:, None]) ** 2 + a2[:, None] * np.sin(TH[None] - f[:, None]) ** 2))
    return ax, r
def compare(ax, r, bx, b, first):
    w = lambda x, y, a: np.subtract(*seen(x, y, a)[::-1]); W = r.mean(1) * 2; out = {}
    new = [a for a in AZ if min(abs(np.angle(np.exp(2j * (a - v))) / 2) for v in first) > np.radians(25)] # sides nobody photographed
    out["width from other sides %"] = np.mean([np.abs(w(bx, b, a) / w(ax, r, a) - 1).mean() for a in new]) * 100
    out["place toward or away, widths"] = np.abs((bx - ax).T @ np.array([-np.sin(first[0]), np.cos(first[0])]) / W).mean()
    vol = lambda q: (q ** 2).sum(); out["volume %"] = abs(vol(b) / vol(r) - 1) * 100
    o = [] # how much of both overlaps, over how much either fills; 1 = the same
    for k in range(0, 40, 3):
        m = max(r[k].max(), b[k].max()) * 1.3 + np.abs(bx[:, k] - ax[:, k]).max(); g = np.linspace(-m, m, 70); X, Y = np.meshgrid(g + (ax[0, k] + bx[0, k]) / 2, g + (ax[1, k] + bx[1, k]) / 2); I = []
        for c, q in ((ax, r), (bx, b)): t = np.arctan2(Y - c[1, k], X - c[0, k]); I.append(np.hypot(X - c[0, k], Y - c[1, k]) < np.interp(t, TH, q[k], period=2 * np.pi))
        o.append((I[0] & I[1]).sum() / max((I[0] | I[1]).sum(), 1))
    out["overlap"] = np.mean(o); return out
res = {}
for name, angles in {"1 photo": [0], "2 photos, 30 degrees apart": [0, 30], "2 photos, 90 degrees apart": [0, 90], "2 photos, from opposite sides": [0, 180], "3 photos, 60 degrees apart": [0, 60, 120]}.items():
    for label, scale in (("size known to 3%", .03), ("size known to 15%", .15)):
        rng = np.random.default_rng(1995); a = np.radians(angles); L = []
        for _ in range(N): H, ax, r = truth(); L.append(compare(ax, r, *rebuild([photo(H, ax, r, x, scale) for x in a], a), a))
        res[f"{name}; {label}"] = {k: [round(float(np.percentile([x[k] for x in L], q)), 2) for q in ((50, 90) if k != "overlap" else (50, 10))] for k in L[0]}
for k, v in res.items(): print(f"{k:46s}", "  ".join(f"{a}: {b[0]} ({b[1]})" for a, b in v.items()))
json.dump({"scenes": N, "each": "middle one, then the worst tenth begins at", "results": res}, open("how-wrong.json", "w"), indent=1)
