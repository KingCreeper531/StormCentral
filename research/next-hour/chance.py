"""How good the chances are: chance.py <set> <results folder> <method,method> [cuts.json to write]

The first method is the reference of the Brier skill. The cut-offs that give
a bias of 1 are written down on the choose days and used unchanged after.
"""
import json, os, sys
import numpy as np
from report import Results, bias, csi, show
from methods import SCORED, THRESHOLDS

P = (np.arange(1001) / 1000) ** 2  # score.py keeps the root
STEPS = np.array([0, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1.0001])

def days_of(R, name, l, t):
    out = np.zeros((len(R.days), 2, 1001))
    for (i, h), r in R.tab[name].items():
        if f"chance_{l}_{t}" in r: out[i] += r[f"chance_{l}_{t}"]
    return out

def above(n):
    """(days, [hits, forecast, observed]) for each cut-off."""
    up = np.cumsum(n[..., ::-1], -1)[..., ::-1]
    return np.stack([up[:, 1], up[:, 0], np.broadcast_to(n[:, 1].sum(-1, keepdims=True), up[:, 1].shape)], 1)

def brier(n):
    """(days, 2): squared error, cells."""
    return np.stack([(n[:, 1] * (1 - P) ** 2 + (n[:, 0] - n[:, 1]) * P ** 2).sum(-1), n[:, 0].sum(-1)], 1)

def cutoffs(R, name):
    """Per lead and threshold: the cut with bias 1, and the one with the best CSI."""
    out = {}
    for l in SCORED:
        for t in THRESHOLDS:
            a = above(days_of(R, name, l, t)).sum(0)
            fair = 1 + int(np.argmin(np.abs(np.log(np.maximum(a[1], 1e-9) / a[2]))[1:]))
            out[f"{l}_{t}"] = (fair, 1 + int(np.argmax(csi(a)[1:])))
    return out

if __name__ == "__main__":
    which, folder, names = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
    R = Results(which, folder, names)
    head = "| | | " + " | ".join(f"{45 if l == 44 else l} min" for l in SCORED) + " |\n|" + " --- |" * 7
    tab = {(n, l, t): days_of(R, n, l, t) for n in names for l in SCORED for t in THRESHOLDS}
    known = json.load(open(os.environ["CUTS"])) if os.environ.get("CUTS") else {}
    cuts = {n: cutoffs(R, n) for n in names}
    for kind, title in enumerate(("CSI with bias near 1", "Best CSI at any cut-off, found on these same days")):
        print(f"\n**{title}**\n\n{head}")
        for t in THRESHOLDS:
            for n in names:
                row = []
                for l in SCORED:
                    c = known[n][f"{l}_{t}"] if kind == 0 and n in known else cuts[n][f"{l}_{t}"][kind]
                    a = above(tab[n, l, t])[:, :, c]
                    row.append(show(R.value(csi, a)) + f", bias {R.value(bias, a)[0]:.2f}")
                print(f"| {t} dBZ | {n} | " + " | ".join(row) + " |")
    if len(names) > 1:
        print(f"\n**Brier skill against {names[0]}, %**\n\n{head}")
        for t in THRESHOLDS:
            for n in names[1:]:
                print(f"| {t} dBZ | {n} | " + " | ".join(show(R.value(lambda a, b: 100 * (1 - a[0] / b[0]), brier(tab[n, l, t]), brier(tab[names[0], l, t])), 1) for l in SCORED) + " |")
    print("\n**Said and happened, %**\n\n| method | dBZ | lead | " + " | ".join(f"{100 * a:.0f}-{min(100, 100 * b):.0f}" for a, b in zip(STEPS, STEPS[1:])) + " |\n|" + " --- |" * (len(STEPS) + 2))
    bins = np.digitize(P, STEPS) - 1
    for n in names:
        for t in THRESHOLDS:
            for l in (30, 60):
                h = tab[n, l, t]; some = h[:, 0, 1:].sum()
                row = []
                for b in range(len(STEPS) - 1):
                    k = bins == b
                    total = np.stack([h[:, 1, k].sum(1), h[:, 0, k].sum(1)], 1)
                    if total[:, 1].sum() < 1000: row.append("-"); continue
                    said = (h[:, 0, k] * P[k]).sum() / total[:, 1].sum()
                    got = R.value(lambda x: x[0] / np.maximum(x[1], 1e-9), total); lo, hi = np.percentile(got[1], [2.5, 97.5])
                    row.append(f"{100 * said:.0f}: {100 * got[0]:.0f} ({100 * lo:.0f}-{100 * hi:.0f}){'' if total[:, 1].sum() >= 0.01 * some else ' rare'}")
                print(f"| {n} | {t} | {l} | " + " | ".join(row) + " |")
    if len(sys.argv) > 4:
        out = {n: {k: v[0] for k, v in c.items()} for n, c in cuts.items()}
        for c in out.values():  # 40 and 50 minutes are only used for arrivals: in between their neighbours
            for t in THRESHOLDS:
                for l in (40, 50): c[f"{l}_{t}"] = round(float(np.interp(l, SCORED, [c[f"{x}_{t}"] for x in SCORED])))
        json.dump(out, open(sys.argv[4], "w"), indent=1)
