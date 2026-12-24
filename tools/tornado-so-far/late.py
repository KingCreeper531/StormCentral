"""
How late tornado reports are sent, and how many tornadoes of Storm Events had one in time. Only to describe, never an input.

  python late.py <reports folder> <days.txt> <judge's work folder>
"""
import os
import sys

import numpy as np

import reports

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tornado-proof"))
import prepare  # noqa: E402

folder, listed, work = sys.argv[1:]
days = [x for x in open(listed).read().split() if os.path.exists(f"{folder}/{x}.txt.gz")]
r = reports.load(folder, days)
late = (r.sent - r.event).to_numpy() / 60
print(len(days), "days,", len(r), "reports first sent inside their storm day; surveys", r.source.str.contains("SURVEY").sum())
W = None
blocks = np.array([np.datetime64(d).astype(int) // 5 for d in days])
names, which = np.unique(blocks, return_inverse=True)
W = np.random.default_rng(1).multinomial(len(names), np.full(len(names), 1 / len(names)), 10000)[:, which].T.astype(float)
at = {d: i for i, d in enumerate(days)}


def share(hit, day):
    i = np.array([at[x] for x in day])
    a, n = np.bincount(i, hit, minlength=len(days)), np.bincount(i, minlength=len(days)).astype(float)
    lo, hi = np.nanpercentile(100 * (a @ W) / np.maximum(n @ W, 1), [5, 95])
    return f"{100 * a.sum() / n.sum():.0f} ({lo:.0f} to {hi:.0f})"


print("minutes late: 10, 25, 50, 75, 90 of 100 below", np.percentile(late, [10, 25, 50, 75, 90]).round())
print("of 100 reports sent within", {m: share(late <= m, r.day) for m in (5, 10, 15, 30, 60, 120)})
tor = [q for q in prepare.tornadoes(work) if q["day"] in at]
best = []
for q in tor:
    k = r[(r.event >= q["t0"] - 900) & (r.event <= q["t1"] + 900)]
    ok = np.zeros(len(k), bool)
    for p in q["pieces"]:
        for la, lo in ((p[2], p[3]), (p[4], p[5]), ((p[2] + p[4]) / 2, (p[3] + p[5]) / 2)):
            ok |= np.hypot((k.lat - la) * 111.195, (k.lon - lo) * 111.195 * np.cos(np.radians(la))).to_numpy() <= 15
    best.append((k.sent[ok].min() - q["t0"]) / 60 if ok.any() else np.inf)
best, day = np.array(best), [q["day"] for q in tor]
print(len(tor), "tornadoes; of 100 with a report known within so many minutes of touchdown:", {m: share(best <= m, day) for m in (5, 10, 15, 30, 60, 120, 1440)})
strong = np.array([q["ef"] >= 2 for q in tor])
print("EF2 and stronger:", strong.sum(), {m: share(best[strong] <= m, [d for d, s in zip(day, strong) if s]) for m in (15, 30, 60, 1440)})
