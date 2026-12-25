"""Rain and storms within the hour by season and region: groups.py <set> <results folder>

Reads chosen.json. Caught, false alarms and the Brier score of the network next
to today's picture, at the cut-offs that were fixed for question D of TEST.md.
"""
import json, sys
import numpy as np
from report import *
from score import POINT
from proof import BLURS, FILE, TODAY, less, said_at, word

def pairs_in(R, n, t, months, where):
    """reach.pairs, for some months and points only."""
    out = np.zeros((len(R.days), 2, 1001))
    for (i, h), r in R.tab[n].items():
        m = R.meta[i, h]
        if int(R.days[i][4:6]) not in months or (m["arrive"] == 255).all((1, 2)).any(): continue
        ok = (m["start"] < 2 * t) & (m["arrive"] != 255).all(0) & where
        came = (m["arrive"] >= 2 * t).any(0); u = r[f"reach_{t}"] if f"reach_{t}" in r else r[f"arrive_{t}"].any(0) * 1000
        out[i] += [np.bincount(u[ok], minlength=1001), np.bincount(u[ok & came], minlength=1001)]
    return out

if __name__ == "__main__":
    F = json.load(open(FILE)); net = F["network"]; R = Results(*sys.argv[1:3], [net, TODAY])
    y, x = np.meshgrid(np.arange(146) * POINT + POINT // 2, np.arange(292) * POINT + POINT // 2, indexing="ij")
    reg, all_ = region_map()[np.minimum(y // 250, 6), np.minimum(x // 250, 13)], range(1, 13)
    parts = [("all", all_, reg > -1), *((s, m, reg > -1) for s, m in (("winter", (12, 1, 2)), ("spring", (3, 4, 5)), ("summer", (6, 7, 8)), ("fall", (9, 10, 11)))),
             *((g, all_, reg == k) for k, g in enumerate(REGIONS))]
    wrong = lambda h, p: np.stack([(h[:, 1] * (1 - p) ** 2 + (h[:, 0] - h[:, 1]) * p ** 2).sum(1), h[:, 0].sum(1)], 1)
    for t in (20, 35):
        print(f"\n**{t} dBZ within the hour**\n\n| | days it came | caught | today | false alarms | today | better than today, Brier % | |\n|" + " --- |" * 8)
        p, q = (np.array(F["within"][n][str(t)]) / 1000 for n in (net, TODAY))
        for name, months, where in parts:
            a, b = pairs_in(R, net, t, months, where), pairs_in(R, TODAY, t, months, where)
            days = int((b[:, 1].sum(1) > 0).sum()); u = F["announce"][net][str(t)]
            if days < 5: print(f"| {name} | {days} | too few days | | | | | |"); continue
            v, w = said_at(a, u), said_at(b, 1)
            d = R.value(lambda x, y: 100 * (1 - x[0] / np.maximum(y[0], 1e-9)), wrong(a, p), wrong(b, q))
            print(f"| {name} | {days} | " + " | ".join(show(R.value(f, z)) for f in (pod, far) for z in (v, w)) + f" | {show(d, 1)} | {word(d)} |")
