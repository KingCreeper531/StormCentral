"""More about compare.py's counts, for information: pairs across kinds, the same area drawn, hours with balloons, seasons."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import *
z = np.load(f"{S}/mchoose-compare.npz"); c, days, keys, hours = z["counts"], list(z["days"]), list(z["keys"]), z["hours"]; T = c.sum(0); csi = lambda v: summary(v)["csi"]
best = {k: int(np.nanargmax(summary(T[i])["csi"])) for i, k in enumerate(keys)}; get = lambda k, j=None: c[:, keys.index(k), best[k] if j is None else j]
def pair(a, b, mask=None, what="csi"):
    m = np.ones(len(days), bool) if mask is None else mask; d = by_day(np.concatenate([a, b], 1)[m], [x for x, q in zip(days, m) if q]); f = lambda v: summary(v[:7])[what] - summary(v[7:])[what]; lo, hi = interval(d, f); return f"{f(d.sum(0)):+.4f} ({lo:+.4f} to {hi:+.4f})"
print("each at its best limit, less refitted trees:", {k: pair(get(k), get("refitted trees")) for k in ("stations line", "stations trees", "both line", "both trees")})
print("the same area drawn as live (nearest limit):"); live = T[0, 0, 1]
for i, k in enumerate(keys):
    j = int(np.argmin(abs(T[i, :, 1] - live))); q = summary(T[i, j]); print(f"  {k:16s} drawn {T[i, j, 1] / live:.2f} CSI {q['csi']:.4f} found {q['found']:.3f} right {q['right']:.3f}; less live: CSI {pair(get(k, j), get('live'))} found {pair(get(k, j), get('live'), None, 'found')}")
w = np.isin(hours, (15, 18, 3, 6)); print("only writings with balloons:", {k: pair(get(k), get("refitted " + k.split()[1]), w) for k in ("balloons line", "balloons trees")})
for n, ms in SEASONS.items(): m = np.array([int(d[4:6]) in ms for d in days]); print(n, "stations trees less refitted trees", pair(get("stations trees"), get("refitted trees"), m), "| line", pair(get("stations line"), get("refitted line"), m))
