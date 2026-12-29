"""The Radar page's own word at each case, as it stands on December 29, 2026 (reading-words.ts), and how often it's right beside a dry forecast. `python radarword.py open|closed`"""
import sys
import numpy as np
from cases import S
FALLS = {0: {"snow": "ppH", "mix": "mmp", "rain": "mmm"}, 1: {"snow": "HHH", "mix": "pHH", "rain": "ppp"}, 2: {"snow": "mmm", "mix": "mmm", "rain": "mmm"}}
def word(here, broad, over, nearest, temp):
    """H "here now", p "probably falling here", m "maybe", - nothing said."""
    kind = "snow" if temp <= 0 else "mix" if temp <= 2 else "rain"
    if here:
        if here >= 3: return "H"
        light = "H" if here != 1 or kind != "rain" else "H" if nearest == 1 else "p" if nearest == 2 else "H" if broad else "p"; edge = here == 1 and not broad
        heat = "H" if temp < 25 else ("p" if edge else "H") if temp < 30 else "m" if edge else "p"; return min(light, heat, key="mpH".index)
    if not over or temp >= 25: return "-"
    return FALLS[int(nearest)][kind][{5: 0, 10: 1, 15: 2}[int(over)]]
if __name__ == "__main__":
    a = np.load(f"cases-{sys.argv[1]}.npz")["a"]
    N = "t i wet snow near gauge  c0 m0 h0 k0 x0 y0  c1 m1 h1 k1 x1 y1  c2 m2 h2 k2 x2 y2  rqi beam dist mm around temp dep airport own here broad over nearest".split(); A = {n: a[:, k] for k, n in enumerate(N)}
    day = (A["t"] // 86400).astype(int); D = np.unique(day); rng = np.random.default_rng(7); wet = A["wet"] > 0; fc = A["mm"] >= .1; month = np.array([int(str(np.datetime64(int(t), "s"))[5:7]) for t in A["t"]]); winter = np.isin(month, (11, 12, 1, 2, 3)); west = np.array([S[int(i)][2] < -104 for i in A["i"]]); n = len(a)
    W = np.array([word(*x) for x in zip(A["here"], A["broad"], A["over"], A["nearest"], A["temp"])])
    def share(sel, hit):
        if not sel.any(): return "no case"
        c = np.array([((day == d) & sel).sum() for d in D]); h = np.array([((day == d) & sel & hit).sum() for d in D]); w = rng.integers(0, len(D), (1000, len(D))); cs = c[w].sum(1); ok = cs > 0
        lo, hi = np.percentile(100 * h[w].sum(1)[ok] / cs[ok], [2.5, 97.5]); return f"{100 * h.sum() / c.sum():.1f} ({lo:.0f}-{hi:.0f}), {c.sum()} cases, {(c > 0).sum()} days"
    print(sys.argv[1], n, "looks", len(D), "days | today's word right", share(fc, wet), f"| wrong in 1,000 looks {1000 * (fc & ~wet).sum() / n:.2f}, finds {100 * (fc & wet).sum() / wet.sum():.0f} of 100")
    for w, nm in (("H", "here now"), ("p", "probably"), ("m", "maybe"), ("-", "nothing")):
        s = W == w; d = s & ~fc; print("==", nm, "| any forecast", share(s, wet)); print("   forecast dry", share(d, wet), "| within 10 min", share(d, A["near"] > 0), "| gauge had something in the hour", share(d, A["gauge"] > 0)); print("   forecast wet", share(s & fc, wet))
        if w in "Hp":
            for t, x in (("Nov-Mar", winter), ("Apr-Oct", ~winter), ("west", west), ("east", ~west), ("snow or mix, up to 2 C", A["temp"] <= 2), ("rain, over 2 C", A["temp"] > 2), ("echo from 20 dBZ", A["here"] > 0), ("faint echo", A["here"] == 0), ("airport near wet", A["nearest"] == 1), ("airport near dry", A["nearest"] == 2), ("none near", A["nearest"] == 0)): print("     dry &", t, share(d & x, wet))
            print(f"   wrong in 1,000 looks it adds {1000 * (d & ~wet).sum() / n:.2f} | looks changed in 1,000 {1000 * d.sum() / n:.1f} | with today's word finds {100 * ((d | fc) & wet).sum() / wet.sum():.0f} of 100")
