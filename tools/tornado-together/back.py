"""
Idea 1: marks moved back along their motion.  python back.py <work> choose|test <table> <days> [s f]

choose: right marks at 2.7 a day for each s (seconds back) and f (how much of the motion counts).
test: one s and f against the places as they are.
"""
import sys

import numpy as np

import rows
import count as C


def moved(q, s, f):
    """The place s seconds of its own motion further back, and f times the motion from there on."""
    a = -s / 1000 / rows.KM
    return q.assign(lat=q.lat + q.north * a, lon=q.lon + q.east * a / np.cos(np.radians(q.lat)), east=q.east * f, north=q.north * f)


def main(work, what, table, listed, *sf):
    days = rows.allowed(open(listed).read().split())
    q, truth, w = rows.load(table, days, at_tornado=False), C.Truth(work), rows.day_weights(days, work)
    if what == "choose":
        W = np.array([w[d] for d in days])[:, None]
        q = q[q.score >= np.sort(q.score)[::-1][min(len(q) - 1, 60 * len(days))]]  # enough for well over 2.7 marks a day
        for f in (1.0, 0.9, 0.8):
            got = [C.Counted(truth, days, moved(q, s, f)).at(2.7, W)[:, 0] for s in range(0, 481, 60)]
            print(f"f {f}: right of 100 at 0, 60 … 480 s back:", " ".join(f"{100 * g[1] / g[0]:.1f}" for g in got), "| found a day", " ".join(f"{g[3]:.2f}" for g in got), flush=True)
        return
    res = {"as they are": C.Counted(truth, days, q), "moved": C.Counted(truth, days, moved(q, float(sf[0]), float(sf[1])))}
    big = sorted(days, key=lambda d: -sum(x["day"] == d for x in truth.near(d)[0]))[:3]
    for leave in ((), big):
        print(f"\n{len(days) - len(leave)} days" + (f", without {', '.join(leave)}" if leave else ""))
        print(C.shown(C.compare(res, w, base="as they are", without=leave)), flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
