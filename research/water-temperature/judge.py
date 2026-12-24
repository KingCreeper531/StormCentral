# The app's estimate of water temperature (5 + 0.75 x the mean air of the last 24 hours) and others, against what gauges measured on the 15th of each month of 2026.
import json, numpy as np, datetime as dt
J = json.load(open("pick.json")); B = set(json.load(open("bad.json"))); W = {d: {k: v for k, v in w.items() if k not in B} for d, w in json.load(open("water.json")).items()}; A = json.load(open("air.json")); R = []
for day, w in W.items():
    d0 = dt.date.fromisoformat(day)
    for s, la, lo in J["pick"]:
        if s not in w or s not in A["near"]: continue
        T = A["daily"].get(A["near"][s][1], {}); t = lambda n, back=0: [T.get(str(d0 - dt.timedelta(days=k + back))) for k in range(n)]
        a1, a7, a14 = t(1), t(8), t(15)
        if any(x is None for x in a1) or sum(x is not None for x in a7) < 7 or sum(x is not None for x in a14) < 13: continue
        m = lambda x: np.mean([v for v in x if v is not None])
        near = [(d, w[o]) for d, o in J["near"][s] if o in w]
        R.append((d0.month, la, w[s], max(0, 5 + .75 * m(a1)), max(0, 5 + .75 * m(a7)), max(0, m(a14)), near[0][1] if near else np.nan, near[0][0] if near else np.nan, m(a7), np.median([v for _, v in near]) if near else np.nan))
R = np.array(R); y = R[:, 2]; print(len(R), "cases,", len({p[0] for p in J["pick"]} & set(A["near"])), "places")
def line(n, p, w=None):
    e = (p - y)[w if w is not None else slice(None)]; e = e[np.isfinite(e)] * 1.8; print(f"  {n:34s} off by {np.abs(e).mean():4.1f} F, bias {e.mean():+4.1f}, half within {np.median(np.abs(e)):4.1f}, worst tenth over {np.quantile(np.abs(e), .9):4.1f}  ({len(e)})")
N = (("app: 5 + 0.75 x last day", 3), ("same, last 8 days", 4), ("mean air of 15 days, not below 0", 5), ("nearest other gauge (to 65 km)", 6), ("median of the 3 nearest", 9))
for n, c in N: line(n, R[:, c])
ok = np.isfinite(R[:, 6]); print("only where another gauge is near:"); [line(n, R[:, c], ok) for n, c in N]
for lo, hi in ((0, 10), (10, 25), (25, 40), (40, 65)):
    w = (R[:, 7] >= lo) & (R[:, 7] < hi); print(f" nearest other gauge {lo}-{hi} km:"); line("app", R[:, 3], w); line("nearest gauge", R[:, 6], w)
print(" by month: app / 8 days / gauge"); print("  ", " ".join(f"{int(m)}: {np.nanmean(np.abs((R[:, 3] - y)[R[:, 0] == m])) * 1.8:.1f}/{np.nanmean(np.abs((R[:, 4] - y)[R[:, 0] == m])) * 1.8:.1f}/{np.nanmean(np.abs((R[:, 6] - y)[R[:, 0] == m])) * 1.8:.1f}" for m in sorted(set(R[:, 0]))))
cat = lambda t: np.where((t >= 10) & (t <= 24), 1, np.where((t < 4) | (t > 29), -1, 0))
for n, c in (("app", 3), ("8 days", 4), ("gauge", 6)): w = np.isfinite(R[:, c]); print(f"  bite index gets the same points for water: {n} {np.mean(cat(R[w, c]) == cat(y[w])):.0%}")
