"""
The one count of RADAR-ONLY.md: right marks at 2.7 a day, "with" less "without".

  python radar_only_count.py <work> <days.txt> <folder with the four lists> [marks a day, 2.7]

<work>/events holds Storm Events. Every tornado that began on a day not asked for is dropped as soon as it is read.
Marks and truth are the common judge's, the level gain.py's; ranges from 10,000 draws of blocks of 5 days (judge.draws). The three limits beside the number
are in the rule. Lists 10 minutes late instead of 7.5: every row of both lists counts 150 seconds later, its place moved on with its own motion.
"""
import sys

import numpy as np
import pandas as pd

import gain
import judge as J
import prepare

LATER = 150
NAMES = ("without", "with", "no-networks", "networks-only")
KINDS = ("right", "to come", "found")


def read(path, days):
    q = pd.read_parquet(path)
    q = q.assign(day=q.day.astype(str), id=q.id.astype(str), t=q.t.astype(float))
    return q[q.day.isin(set(days))]


def window(q):
    b = q.day.map({d: prepare.run.begins(d) for d in q.day.unique()})
    return q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)]


def later(q, s=LATER):
    lat = q.lat + q.north * s / 1000 / J.KM
    return q.assign(t=q.t + s, lat=lat, lon=q.lon + q.east * s / 1000 / (J.KM * np.cos(np.radians(q.lat))))


def span(d, w, p, by=1):
    a, b = np.percentile(d @ w, [50 - p / 2, 50 + p / 2]) * by
    return f"[{a:+.1f} to {b:+.1f}]"


def main():
    work, listed, folder, *goal = sys.argv[1:]
    goal, days = float(goal[0]) if goal else 2.7, sorted(set(open(listed).read().split()))
    keep = set(days)
    tor = [x for x in prepare.tornadoes(work) if x["day"] in keep]
    total = np.array([sum(x["day"] == d for x in tor) for d in days], float)
    big = np.argsort(-total, kind="stable")[:3]
    gain.J.DRAWS = gain.DRAWS
    w, rest = J.draws(days), np.ones(len(days))
    rest[big] = 0
    strong = {x["id"] for x in tor if x["ef"] >= 2}
    said = {n: read(f"{folder}/{n}.parquet", days) for n in NAMES}
    # What is place and what is forecast: each chance at the other one's place.
    said["the chance of without, the place of with"] = said["with"].assign(score=said["without"].score.to_numpy())
    said["the chance of with, the place of without"] = said["without"].assign(score=said["with"].score.to_numpy())
    assert all((said["with"][k].to_numpy() == said["without"][k].to_numpy()).all() for k in ("day", "t", "id"))
    print(f"{len(days)} days, {int(total.sum())} tornadoes, {len(strong)} of them EF2 and stronger; the three biggest days {[int(total[k]) for k in big]}; {goal} marks a day")
    got = {}

    def count(name, q):
        got[name], h = gain.count(window(q), days, tor, [], goal)
        g = {k: int(v.sum()) for k, v in got[name].items()}
        print(f"{name}: level {h:.5g}, marks {g['marks']}, right {g['right']} ({100 * g['right'] / g['marks']:.1f} of 100), still to come {g['to come']}, tornadoes found {g['found']}", flush=True)

    def against(new, old):
        out = {}
        for k in KINDS:
            d = got[new][k] - got[old][k]
            out[k] = d.sum(), (d * rest).sum()
            print(f"  {k}: {d.sum():+.0f}, 99.7% {span(d, w, 99.7)}, 95% {span(d, w, 95)}, 90% {span(d, w, 90)}; without the three biggest days {(d * rest).sum():+.0f}, 90% {span(d * rest, w, 90)}")
        return out

    for n in said:
        count(n, said[n])
    print("\nTHE NUMBER, with less without:")
    a = against("with", "without")
    d = got["with"]["right"] - got["without"]["right"]
    low = np.percentile(d @ w, 0.15)
    for n in ("without", "with"):
        count(f"{n}, lists after 10 minutes", later(said[n]))
    late = got["with, lists after 10 minutes"]["right"].sum() - got["without, lists after 10 minutes"]["right"].sum()
    checks = {
        "99.7% range above zero": low > 0, "above zero without the three biggest days": a["right"][1] > 0, "still to come doesn't fall, all days": a["to come"][0] >= 0,
        "nor without the three biggest": a["to come"][1] >= 0, f"above zero with lists after 10 minutes ({late:+.0f})": late > 0,
    }  # fmt: skip
    for k, v in checks.items():
        print(f"  {'yes' if v else 'NO ':3s} {k}")
    print("RESULT:", "it wins" if all(checks.values()) else "over: no" if d.sum() <= 0 else "neither a win nor over: `second` is read")
    print("\nBeside it, deciding nothing")
    for new, old in (("no-networks", "without"), ("networks-only", "without"), ("with", "networks-only"), ("the chance of without, the place of with", "without"), ("the chance of with, the place of without", "without")):
        print(f"{new} less {old}:")
        against(new, old)
    print("by year:", {y: int(d[[i for i, x in enumerate(days) if x[:4] == y]].sum()) for y in sorted({x[:4] for x in days})})
    print("days better", int((d > 0).sum()), "worse", int((d < 0).sum()), "the same", int((d == 0).sum()))


if __name__ == "__main__":
    main()
