import json, math, sys, numpy as np, datetime as dt
from collections import defaultdict
BP = [(0, 9.0, 0, 50), (9.1, 35.4, 51, 100), (35.5, 55.4, 101, 150), (55.5, 125.4, 151, 200), (125.5, 225.4, 201, 300), (225.5, 325.4, 301, 500)]
def aqi(c):
    c = math.floor(c * 10) / 10
    for a, b, i, j in BP:
        if c <= b: return round((j - i) / (b - a) * (max(c, a) - a) + i)
    return 500
def nowcast(v):   # EPA: 12 hours, newest first; two of the newest three must be there
    v = v[:12]
    if sum(x is not None for x in v[:3]) < 2: return None
    k = [x for x in v if x is not None]
    if max(k) <= 0: return 0.0
    w = max(.5, min(k) / max(k)); p = [(w ** i, x) for i, x in enumerate(v) if x is not None]
    return sum(a * x for a, x in p) / sum(a for a, x in p)
cat = lambda a: 0 if a <= 50 else 1 if a <= 100 else 2 if a <= 150 else 3 if a <= 200 else 4 if a <= 300 else 5
def run(name):
    d = json.load(open(name + ".json")); sites = d["sites"]; by = defaultdict(dict)
    for k, t, a, *_ in d["obs"]: by[t][k] = a
    R = []
    xy = {k: (math.radians(a), math.radians(b)) for k, (a, b) in sites.items()}
    def km(p, q): return 6371 * 2 * math.asin(math.sqrt(math.sin((p[0] - q[0]) / 2) ** 2 + math.cos(p[0]) * math.cos(q[0]) * math.sin((p[1] - q[1]) / 2) ** 2))
    near = {k: sorted((km(xy[k], xy[j]), j) for j in sites if j != k)[:25] for k in d["picked"]}
    for k in d["picked"]:
        m = d["model"].get(k)
        if not m: continue
        idx = {t: i for i, t in enumerate(m["time"])}
        for t, o in by.items():
            if k not in o: continue
            i = idx.get(t[:16]);
            if i is None or i < 11: continue
            pm = [m["pm2_5"][i - j] for j in range(12)]; nc = nowcast(pm); shown = m["us_aqi_pm2_5"][i]
            if nc is None or shown is None: continue
            n = next(((dk, o[j]) for dk, j in near[k] if j in o and dk > .2), None)
            # the measured nearest one as it can be had: an hour old
            t1 = (dt.datetime.fromisoformat(t) - dt.timedelta(hours=1)).isoformat(); o1 = by.get(t1, {}); late = next(((dk, o1[j]) for dk, j in near[k] if j in o1 and dk > .2), None)
            R.append((o[k], shown, aqi(nc), aqi(pm[0]), n[1] if n else None, n[0] if n else None, late[1] if late else None))
    a = np.array([[np.nan if x is None else x for x in r] for r in R], float); off = a[:, 0]
    print(f"\n== {name}: {len(a)} station hours; official unhealthy (151+): {(off > 150).sum()}, over 100: {(off > 100).sum()}; nearest other station: median {np.nanmedian(a[:, 5]):.0f} km")
    for n, c in (("app today (24 h mean, model)", 1), ("model by EPA's NowCast", 2), ("model, this hour alone", 3), ("nearest other station", 4), ("nearest, an hour old", 6)):
        p = a[:, c]; ok = ~np.isnan(p); e = p[ok] - off[ok]; bad = ok & (off > 150); same = np.mean([cat(x) == cat(y) for x, y in zip(p[ok], off[ok])])
        s = f"  {n:30s} off by {np.abs(e).mean():5.1f} (median {np.median(np.abs(e)):.0f}), bias {e.mean():+.1f}, same color {same:.0%}"
        if bad.sum() > 20: s += f" | unhealthy air: said 100 or less in {(p[bad] <= 100).mean():.0%}, 50 or less in {(p[bad] <= 50).mean():.0%}"
        g = ok & (off <= 100); s += f" | said 151+ when it was 100 or less: {(p[g] > 150).mean():.1%}"
        print(s)
    for lo, hi in ((0, 15), (15, 40), (40, 80), (80, 400)):
        q = (a[:, 5] >= lo) & (a[:, 5] < hi)
        if q.sum() > 200: print(f"     nearest station {lo}-{hi} km ({q.sum()}): station off by {np.nanmean(np.abs(a[q, 4] - off[q])):.1f}, app today {np.nanmean(np.abs(a[q, 1] - off[q])):.1f}, model NowCast {np.nanmean(np.abs(a[q, 2] - off[q])):.1f}")
for w in sys.argv[1:] or ["ny2023", "la2025", "now"]: run(w)
