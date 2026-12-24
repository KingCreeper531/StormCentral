# Which gauge's temperature to take: how far off the nearest is, by distance and by kind of water, on the 15th of each month of 2026.
import json, math, re, numpy as np
from kind import kind
names = json.load(open("names.json")); W = json.load(open("year.json")); at = {x["station"]: (x["lat"], x["lon"]) for x in json.load(open("tw.json"))["data"]}; days = sorted(W); S = {}
for d in days:
    for k, v in W[d].items(): S.setdefault(k, {})[d] = v
def bad(k):
    v = S.get(k, {}); x = list(v.values())
    if re.search(r"\bWELL\b", names.get(k, [""])[0].upper()): return "well"
    if len(x) < 4: return "too little known"
    if sum(not -1 <= t <= 40 for t in x) >= 2: return "no water"
    v = {d: t for d, t in v.items() if -1 <= t <= 40}; x = list(v.values())
    if len(x) >= 6 and max(x) - min(x) < 3 and at[k][0] > 30: return "stuck"
    if len(x) >= 6 and at[k][0] > 30 and np.mean([v[d] for d in v if d[5:7] in ("06", "07", "08")] or [99]) < np.mean([v[d] for d in v if d[5:7] in ("12", "01", "02")] or [-99]) + 2: return "no summer"
    if any(abs(v[a] - v[b]) > 17 for a, b in zip(days, days[1:]) if a in v and b in v): return "jumps"
    if at[k][0] < 50 and any(v.get(f"2026-{m}-15", 99) < 1 for m in ("06", "07", "08", "09")): return "ice in summer"
if __name__ == "__main__":
    B = {k: b for k in at if (b := bad(k) or (None if k in names else "no name"))}; c = {}
    for b in B.values(): c[b] = c.get(b, 0) + 1
    print(len(at), "gauges, left out:", c); ok = [k for k in at if k not in B]; K = {k: kind(names[k][0]) if k in names else None for k in ok}
    A = np.radians([at[k] for k in ok]); n = len(ok); M = np.array([[S.get(k, {}).get(d, np.nan) for d in days] for k in ok]); M[(M < -1) | (M > 40)] = np.nan; R = []
    for i in range(n):
        h = np.sin((A[:, 0] - A[i, 0]) / 2) ** 2 + np.cos(A[:, 0]) * math.cos(A[i, 0]) * np.sin((A[:, 1] - A[i, 1]) / 2) ** 2; D = 12742 * np.arcsin(np.sqrt(h)); o = [j for j in np.argsort(D)[:60] if j != i and .3 < D[j] <= 100]
        for t in range(12):
            if np.isnan(M[i, t]): continue
            near = [j for j in o if not np.isnan(M[j, t])]
            if not near: R.append((i, t, np.nan, np.nan, 0, np.nan, np.nan)); continue
            j = near[0]; s = next((q for q in near if K[ok[q]] == K[ok[i]] and K[ok[i]]), None)
            R.append((i, t, D[j], M[j, t] - M[i, t], 0 if None in (K[ok[i]], K[ok[j]]) else 1 if K[ok[i]] == K[ok[j]] else 2, D[s] if s is not None else np.nan, M[s, t] - M[i, t] if s is not None else np.nan))
    R = np.array(R); e = np.abs(R[:, 3]) * 1.8
    print(len(R), "cases; nearest within 65 km in", f"{np.mean(R[:, 2] <= 65):.0%}")
    for lo, hi in ((0, 10), (10, 25), (25, 40), (40, 65), (65, 100)):
        w = (R[:, 2] >= lo) & (R[:, 2] < hi); print(f"  {lo:3d}-{hi} km: {e[w].mean():.1f} F, half within {np.median(e[w]):.1f}, one in ten over {np.quantile(e[w], .9):.1f} ({w.sum()})", *[f"| {t} {e[w & (R[:, 4] == g)].mean():.1f} ({(w & (R[:, 4] == g)).sum()})" for g, t in ((1, "same kind"), (2, "other kind"), (0, "not known"))])
    for k in ("river", "lake", "salt"):
        w = np.array([K[ok[int(i)]] == k for i in R[:, 0]]); m = w & (R[:, 2] <= 65); s = w & (R[:, 5] <= 65); b = m & s; print(f" at a {k} gauge: nearest of any kind {e[m].mean():.1f} ({m.sum()}); where one of its kind is within 65 km: nearest {e[b].mean():.1f}, nearest of its kind {(np.abs(R[b, 6]) * 1.8).mean():.1f} ({b.sum()})")
    json.dump(B, open("bad.json", "w"))
