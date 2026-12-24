"""Does rain reach a place within the hour? reach.py <set> <results folder> <train results folder> <method,method>

The highest chance of any lead isn't yet the chance of "within the hour".
What it means is counted on training days (score.py train ...), then tested here.
Places at 20 (or 35) dBZ or more at the start are left out, as in TEST.md.
"""
import sys
import numpy as np
from scipy.optimize import isotonic_regression
from report import Results, show, csi, pod, far

STEPS = np.array([0, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1.0001])

def pairs(R, name, t):
    """(days, 2, 1001): places by highest chance, and those where it came."""
    out = np.zeros((len(R.days), 2, 1001))
    for (i, h), r in R.tab[name].items():
        m = R.meta[i, h]
        if (m["arrive"] == 255).all((1, 2)).any(): continue
        ok = (m["start"] < 2 * t) & (m["arrive"] != 255).all(0)
        came = (m["arrive"] >= 2 * t).any(0)
        # A picture of yes and no has two values: its chances are those of "it says so" and "it does not".
        u = r[f"reach_{t}"] if f"reach_{t}" in r else r[f"arrive_{t}"].any(0) * 1000
        out[i] += [np.bincount(u[ok], minlength=1001), np.bincount(u[ok & came], minlength=1001)]
    return out

def table_from(R, name, t):
    a, y = pairs(R, name, t).sum(0)
    return isotonic_regression(y / np.maximum(a, 1), weights=np.maximum(a, 1e-6)).x

if __name__ == "__main__":
    which, folder, train, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(",")
    R = Results(which, folder, names); T = Results("train", train, names)
    print(f"counted on {len({i for i, _ in T.meta})} training days, tested on {len({i for i, _ in R.meta})} days\n")
    for t in (20, 35):
        errors = {}
        print(f"\n**{t} dBZ within the hour: said, and came of 100**\n\n| method | " + " | ".join(f"{100 * a:.0f}-{min(100, 100 * b):.0f}" for a, b in zip(STEPS, STEPS[1:])) + " |\n|" + " --- |" * len(STEPS))
        lines = []
        for n in names:
            p = table_from(T, n, t); h = pairs(R, n, t); b = np.digitize(p, STEPS) - 1; row = []
            for j in range(len(STEPS) - 1):
                k = b == j; two = np.stack([h[:, 1, k].sum(1), h[:, 0, k].sum(1)], 1)
                if two[:, 1].sum() < 100: row.append("-"); continue
                said = (h[:, 0, k] * p[k]).sum() / two[:, 1].sum(); v = R.value(lambda x: x[0] / np.maximum(x[1], 1), two); lo, hi = np.percentile(v[1], [2.5, 97.5])
                row.append(f"{100 * said:.0f}: {100 * v[0]:.0f} ({100 * lo:.0f}-{100 * hi:.0f}), n={two[:, 1].sum():.0f}")
            print(f"| {n} | " + " | ".join(row) + " |")
            errors[n] = np.stack([(h[:, 1] * (1 - p) ** 2 + (h[:, 0] - h[:, 1]) * p ** 2).sum(1), h[:, 0].sum(1)], 1)
            up = np.cumsum(h[..., ::-1], -1)[..., ::-1]; seen = h[:, 1].sum(1)
            # The cut-off that announces as often as it comes is taken from the training days.
            a = np.cumsum(pairs(T, n, t).sum(0)[:, ::-1], -1)[:, ::-1]; c = 1 + int(np.argmin(np.abs(a[0, 1:] - a[1, 0])))
            for what, cut in (("as often as it comes", c), ("from 50 % on", int(np.searchsorted(p, .5))), ("from 30 % on", int(np.searchsorted(p, .3)))):
                if cut > 1000: continue
                x = np.stack([up[:, 1, cut], up[:, 0, cut], seen], 1)
                lines.append(f"| {n} | {what} | " + " | ".join(show(R.value(f, x)) for f in (pod, far, csi)) + " |")
        print("\n| method | announced | caught | false alarm share | CSI |\n| --- | --- | --- | --- | --- |\n" + "\n".join(lines))
        for n in names[1:]:
            print(f"\nBrier skill of {n} against {names[0]}: " + show(R.value(lambda a, b: 100 * (1 - a[0] / b[0]), errors[n], errors[names[0]]), 1) + " %")
