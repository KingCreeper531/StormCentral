"""Within the hour, counted at every 2-minute scan (every.py) instead of six moments.

    within.py fix <train results> <every train> <method,method>      writes within.json
    within.py check <set> <results> <every> <method,method>          said against came, and what the app's steps mean
    within.py late <set> <results> <every> <method>                  the same for somebody who looks some minutes later

within.json: for each method and dBZ, the chance in thousandths for 0, 1, ... 1000,
the highest chance of any lead (its root). The table in chosen.json, with which the
proof was made, stays as it was.
"""
import json, os, sys
import numpy as np
from scipy.optimize import isotonic_regression
from report import Results, csi, far, pod, show, span
from chance import STEPS
from proof import less

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "within.json")
MOST_MISSING = 2  # of the 30 scans

def starts(R, name, every):
    """Day, highest chance, start and all scans at the points that can be judged."""
    for (i, h), r in R.tab[name].items():
        p = f"{every}/{R.days[i]}_{h:02}.npz"
        if not os.path.exists(p): continue
        f, m = np.load(p)["field"], R.meta[i, h]
        if ((f == 255).all((1, 2))).sum() > MOST_MISSING: continue
        yield i, r, m["start"], f, (m["start"] != 255) & ((f == 255).sum(0) <= MOST_MISSING)

def seen(f, t): return (f >= 2 * t) & (f != 255)

def reach(r, t): return r[f"reach_{t}"] if f"reach_{t}" in r else r[f"arrive_{t}"].any(0) * 1000

def pairs(R, name, every, t, after=0):
    """(days, 2, 1001) as in reach.py. `after`: only places where nothing came by that minute, and what came later."""
    out = np.zeros((len(R.days), 2, 1001)); k = after // 2
    for i, r, start, f, ok in starts(R, name, every):
        s = seen(f, t); ok = ok & (start < 2 * t) & ~s[:k].any(0); came = s[k:].any(0); u = reach(r, t)
        out[i] += [np.bincount(u[ok], minlength=1001), np.bincount(u[ok & came], minlength=1001)]
    return out

def table(R, name, every, t):
    a, y = pairs(R, name, every, t).sum(0)
    return isotonic_regression(y / np.maximum(a, 1), weights=np.maximum(a, 1e-6)).x

def steps(R, h, b, n):
    for j in range(n):
        k = b == j; two = np.stack([h[:, 1, k].sum(1), h[:, 0, k].sum(1)], 1)
        if two[:, 1].sum(): yield j, k, two[:, 1].sum(), R.value(lambda x: 100 * x[0] / np.maximum(x[1], 1), two)

if __name__ == "__main__":
    what = sys.argv[1]
    if what == "fix":
        results, every, names = sys.argv[2], sys.argv[3], sys.argv[4].split(",")
        R = Results("train", results, names)
        json.dump({n: {t: np.round(1000 * table(R, n, every, t)).astype(int).tolist() for t in (20, 35)} for n in names}, open(FILE, "w"), separators=(",", ":")); sys.exit()
    which, results, every, names = sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5].split(",")
    F = json.load(open(FILE)); R = Results(which, results, names)
    for n in names:
        for t in (20, 35):
            p = np.array(F[n][str(t)]) / 1000; tens = np.floor(p * 10 + 0.5).astype(int)
            if what == "late":
                for after in (0, 4, 8, 12, 16, 20):
                    h = pairs(R, n, every, t, after)
                    print(f"{n}, {t} dBZ, nothing there {after:2} min after the scan: " + "; ".join(f"{100 * (h[:, 0, k] * p[k]).sum() / c:.0f}: {show(v, 0)}" for j, k, c, v in steps(R, h, np.digitize(p, STEPS) - 1, 11) if j))
                continue
            h = pairs(R, n, every, t); some = h[:, 0, p >= .05].sum(); worst = 0
            print(f"\n**{n}, {t} dBZ, {len({i for (i, _) in R.meta})} days: said and came, %**\n")
            for j, k, c, v in steps(R, h, np.digitize(p, STEPS) - 1, 11):
                said = 100 * (h[:, 0, k] * p[k]).sum() / c; counts = c >= 0.01 * some and said >= 5
                if counts: worst = max(worst, abs(said - v[0]))
                print(f"- said {said:.0f}, came {show(v, 0)}" + ("" if counts else " (not counted)"))
            print(f"- at most {worst:.1f} points off\n\nIn tenths, as the app says it: " + "; ".join(f"{j}: {show(v, 0)}" for j, k, c, v in steps(R, h, tens, 11)))
            for a, b in ((0, 0), (3, 4), (5, 7), (8, 10)):
                k = (tens >= a) & (tens <= b); two = np.stack([h[:, 1, k].sum(1), h[:, 0, k].sum(1), h[:, 1].sum(1)], 1)
                print(f"- {a} to {b} in 10: came {show(R.value(lambda x: 100 * x[0] / np.maximum(x[1], 1), two), 0)} %; {show(R.value(lambda x: 100 * x[0] / np.maximum(x[2], 1), two), 0)} % of all that came was here")
