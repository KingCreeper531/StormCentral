"""Count 2a, decided by PLAN.md:  python judge_marks.py <csv>   Ranges 99%, floods drawn again (gauges of one flood stay together)."""
import collections
import csv
import sys

import numpy as np

rows = list(csv.DictReader(open(sys.argv[1])))
seen, r = set(), []
for x in rows:  # a gauge in two outlines of the same flood counts once, the first
    k = (x["flood"].split("_Region")[0], x["lid"])
    if k not in seen:
        seen.add(k)
        r.append(x | dict(event=k[0]))
print(len(r), "pairs of gauge and flood;", dict(collections.Counter("counted" if not x["why"] else x["why"].split(" (")[0] for x in r)))


def say(name, g, a, b):
    ev = sorted({x["event"] for x in g})
    A, B, P, N = (np.array([sum(f(x) for x in g if x["event"] == e) for e in ev]) for f in (lambda x: float(x[a]), lambda x: float(x[b]), lambda x: float(x[a]) / max(float(x[b]), 0.01), lambda x: 1))
    i = np.random.default_rng(0).integers(0, len(ev), (10000, len(ev)))
    ran = lambda u, v: "[" + " to ".join(f"{100 * q:.0f}" for q in np.percentile(u[i].sum(1) / v[i].sum(1), [0.5, 99.5])) + "]"
    s = np.array([float(x[a]) / max(float(x[b]), 0.01) for x in g])
    print(f"  {name:30s} by area {100 * A.sum() / B.sum():.0f} {ran(A, B)}; mean of gauges {100 * s.mean():.0f} {ran(P, N)}; middle {100 * np.median(s):.0f}; over 25: {(s > 0.25).sum()} of {len(s)}")


good = [x for x in r if not x["why"]]
for name, g in (("automatic, all", good), ("automatic, without Harvey and Monroe", [x for x in good if "Harvey" not in x["event"] and x["lid"] != "mlul1"]), ("and without the two whose stretch ends inside the 3 miles (seen on the maps afterwards)", [x for x in good if "Harvey" not in x["event"] and x["lid"] not in ("mlul1", "lngs1", "mchi4")])):
    print(name, len(g), "gauges,", len({x["event"] for x in g}), "floods")
    say("missed, over 30 m away", g, "missed", "land")
    say("too much, over 30 m away", g, "much", "own")
g = [x for x in good if x["e_missed"]]
print("where there is an engineers' picture:", [(x["lid"], x["event"], f"missed {100 * float(x['missed']) / float(x['land']):.0f} automatic, {100 * float(x['e_missed']) / float(x['land']):.0f} engineers") for x in g])
