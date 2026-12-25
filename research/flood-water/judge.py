"""Count 1, decided by PLAN.md:  python judge.py <csv>…   Ranges 99%, gauges drawn again. A gauge counts by its share, all alike; and by area."""
import csv
import sys

import numpy as np

rows = [r for f in sys.argv[1:] for r in csv.DictReader(open(f))]
good = [r for r in rows if not r["why"]]
print(len({r["lid"] for r in rows}), "gauges,", len({r["lid"] for r in good}), "counted")
r = np.random.default_rng(0)


def line(name, a, b):
    a, b = np.array(a, float), np.array(b, float)
    k = b >= 1  # at least a hectare
    s, i = a[k] / b[k], r.integers(0, k.sum(), (10000, k.sum()))
    ran = lambda v: "[" + " to ".join(f"{100 * x:.0f}" for x in np.percentile(v, [0.5, 99.5])) + "]"
    print(f"  {name:34s} by area {100 * a.sum() / b.sum():.1f} {ran(a[i_all(a)].sum(1) / b[i_all(a)].sum(1))}; mean of gauges {100 * s.mean():.1f} {ran(s[i].mean(1))}; middle {100 * np.median(s):.1f}; over 25: {100 * (s > 0.25).mean():.0f} of 100 gauges ({k.sum()})")


def i_all(a, seen={}):
    if len(a) not in seen:
        seen[len(a)] = np.random.default_rng(1).integers(0, len(a), (10000, len(a)))
    return seen[len(a)]


for st in ("minor", "moderate", "major"):
    g = [x for x in good if x["stage"] == st]
    f = lambda c: [x[c] for x in g]
    print(st, len(g), "gauges")
    line("missed, over 30 m away", f("missed"), f("land"))
    line("missed, any distance", f("missed0"), f("land"))
    line("too much, over 30 m away", f("much"), f("auto"))
    line("too much, any distance", f("much0"), f("auto"))
