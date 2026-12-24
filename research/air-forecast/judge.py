# Is the forecast closer when it's moved by what a station nearby measured, and that fades? Chosen on one half of the days, judged on the other.
import json, math, sys, glob, numpy as np
H = 48; LATE = 2                       # the newest index is for the hour that began two hours ago
def load(name):
    d = json.load(open(name)); sites = d["sites"]; T = next(iter(d["model"].values()))["time"]; n = len(T); at = {t: i for i, t in enumerate(T)}
    O = {}
    for k, v in d["obs"].items():
        a = np.full((2, n), np.nan)
        for t, x in v.items():
            i = at.get(t)
            if i is not None:
                if x[0] is not None: a[0, i] = x[0]; a[1, i] = max(y for y in x if y is not None)
        O[k] = a
    def km(p, q):
        r = math.radians; return 12742 * math.asin(math.sqrt(math.sin(r(q[0] - p[0]) / 2) ** 2 + math.cos(r(p[0])) * math.cos(r(q[0])) * math.sin(r(q[1] - p[1]) / 2) ** 2))
    rows = []
    fine = [k for k in O if np.isfinite(O[k][0]).sum() > n * .3]
    for k in d["picked"]:
        m = d["model"].get(k)
        if not m: continue
        near = sorted((km(sites[k], sites[j]), j) for j in fine if j != k and abs(sites[j][0] - sites[k][0]) < .4); near = [j for x, j in near if .2 < x <= 40.2][:4]
        M = np.array([[np.nan if v is None else v for v in m[c]] for c in ("us_aqi_pm2_5", "us_aqi")], float)
        rows.append((k, O[k], M, [O[j] for j in near]))
    return T, rows
def cases(name, which=0):
    """obs nearby, model then, model ahead (H), truth ahead (H), day of the start"""
    T, rows = load(name); out = []
    for k, o, M, near in rows:
        if not near: continue
        for i in range(LATE, len(T) - H):
            if i % 3: continue
            x = next((a[which, i - LATE] for a in near if np.isfinite(a[which, i - LATE])), np.nan)
            if np.isfinite(x) and np.isfinite(M[which, i - LATE]): out.append((x, M[which, i - LATE], M[which, i:i + H], o[which, i:i + H], i // 24))
    return [np.array([c[j] for c in out]) for j in range(5)]
h = np.arange(H)
def moved(c, a, tau, floor=0.): return np.maximum(0, c[2] + (floor + (a - floor) * np.exp(-h / tau)) * (c[0] - c[1])[:, None])
def off(p, y): return np.nanmean(np.abs(p - y))
def pick(cs, part):
    best = None
    for a in np.arange(.1, 1.01, .1):
        for tau in (3, 6, 12, 24, 48, 96, 1e9):
            for fl in (0,):
                e = np.mean([off(moved([x[c[4] % 2 == part] for x in c], a, tau), c[3][c[4] % 2 == part]) for c in cs])
                if best is None or e < best[0]: best = (e, a, tau)
    return best
def show(names, which, label):
    C = {n: cases(n, which) for n in names}; e, a, tau = pick(C.values(), 0); print(f"\n#### {label}: chosen on the even days: weight {a:.1f}, fading over {tau:g} h")
    for n, c in C.items():
        w = c[4] % 2 == 1; c = [x[w] for x in c]; y = c[3]; mv = moved(c, a, tau); keep = np.repeat(c[0][:, None], H, 1)
        print(f"== {n[:-5]}: {len(y)} starts, station days {len(y) * 3 // 24}, unhealthy hours (151+) {(y > 150).sum()}, over 100 {(y > 100).sum()}")
        for lo, hi in ((0, 6), (6, 12), (12, 24), (24, 48)):
            s = slice(lo, hi); Y = y[:, s]; line = f"   {lo:2d}-{hi:2d} h: off by model {off(c[2][:, s], Y):5.1f}  moved {off(mv[:, s], Y):5.1f}  kept as measured {off(keep[:, s], Y):5.1f}"
            bad = Y > 100; ok = Y <= 50
            if bad.sum() > 200: line += " | over 100: said 100 or less " + " / ".join(f"{(p[:, s][bad] <= 100).mean():.0%}" for p in (c[2], mv, keep))
            line += " | 50 or less: said over 100 " + " / ".join(f"{(p[:, s][ok] > 100).mean():.1%}" for p in (c[2], mv, keep)); print(line)
names = sys.argv[1:] or [n for n in sorted(glob.glob("*.json")) if n not in ("october-2025.json", "plains-and-lakes-smoke-2025.json")]
show(names, 0, "fine particles"); show(names, 1, "the index of all pollutants")
print("\nEach period with a rule chosen on all the others:")
C = {n: cases(n, 1) for n in names}
for n in names:
    b = None
    for a in np.arange(.1, 1.01, .1):
        for tau in (3, 6, 12, 24, 48, 96, 1e9):
            e = np.mean([off(moved(C[m], a, tau), C[m][3]) for m in names if m != n])
            if b is None or e < b[0]: b = (e, a, tau)
    c = C[n]; mv = moved(c, b[1], b[2]); print(f"   {n[:-5]:26s} weight {b[1]:.1f} fading {b[2]:g} h: first 12 h {off(c[2][:, :12], c[3][:, :12]):.1f} -> {off(mv[:, :12], c[3][:, :12]):.1f}, 12-24 h {off(c[2][:, 12:24], c[3][:, 12:24]):.1f} -> {off(mv[:, 12:24], c[3][:, 12:24]):.1f}, 24-48 h {off(c[2][:, 24:], c[3][:, 24:]):.1f} -> {off(mv[:, 24:], c[3][:, 24:]):.1f}")
