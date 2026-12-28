"""
Does a new version have more right marks than the old one? The common count for GAIN.md.

  python gain.py <work> <days.txt> <old.parquet> <new.parquet> [marks a day, 2.7] [--listed] [--without days.txt]

Both files as judge.py wants them (day, t, lat, lon, east, north, score, id). <work> needs only events/ (Storm Events) and, for the
marks before a warning, warn/ (prepare.py fetches both). --listed: the places of BOTH files are the storm list's and are moved with
at_tornado first. If only one side stands there (a rebuild of TORP stands at the rotation), use contest.py instead.

Each version's level is set so that it makes as many marks as asked for on all days together. Right marks are told apart by the
tornadoes they are right about:
  to come    at least one of them touches down when the mark begins or later: a forecast
  on ground  none to come, but one is still on the ground
  over       all of them had ended (at most 5 minutes before)
"""
import argparse

import numpy as np
import pandas as pd

import judge as J
import prepare

DRAWS = 10000
KINDS = ("right", "to come", "on ground", "over", "early")


def level(tables, begins, goal):
    """The lowest level with at most `goal` marks in all."""
    n = lambda h: sum(sum(b <= q[0][i] < b + 86400 for i in J.marks(q, h)) for q, b in zip(tables, begins))
    s = np.unique(np.concatenate([q[5] for q in tables]))
    if n(s[0]) < goal:
        raise SystemExit(f"too few rows: only {n(s[0])} marks at the lowest score, {goal:.0f} needed")
    a, b = 0, len(s) - 1  # a makes too many
    while b - a > 1:
        m = (a + b) // 2
        a, b = (m, b) if n(s[m]) > goal else (a, m)
    return s[b]


def kind(t, tornadoes):
    if any(x["t0"] >= t for x in tornadoes):
        return "to come"
    return "on ground" if any(x["t1"] >= t for x in tornadoes) else "over"


def count(said, days, tor, war, goal):
    """Per day: marks, right marks and their kinds, tornadoes found; and the level."""
    import shapely

    by = dict(tuple(said.groupby("day")))
    tables = [J.table(by.get(d, said[:0])) for d in days]
    begins = [prepare.run.begins(d) for d in days]
    h = level([q for q in tables if len(q[0])], [b for q, b in zip(tables, begins) if len(q[0])], goal * len(days))
    out = {k: np.zeros(len(days)) for k in ("marks", *KINDS, "found")}
    for d, (day, q, b) in enumerate(zip(days, tables, begins)):
        near = [x for x in tor if x["t1"] > b - 7200 and x["t0"] < b + 93600]
        points, found = J.path(near), set()
        for i in J.marks(q, h):
            r = [near[k] for k in J.right(q, i, points)]
            found |= {x["id"] for x in r if x["day"] == day}
            if not b <= q[0][i] < b + 86400:
                continue
            out["marks"][d] += 1
            if r:
                t, spots = q[0][i], [(q[2][i], q[1][i])] + [(x["lon"], x["lat"]) for x in r]
                out["right"][d] += 1
                out[kind(t, r)][d] += 1
                out["early"][d] += not any(w["t0"] <= t < w["t1"] and any(shapely.contains_xy(w["area"], x, y) for x, y in spots) for w in war)
        out["found"][d] = len(found)
    return out, h


def main():
    a = argparse.ArgumentParser()
    a.add_argument("work"), a.add_argument("days"), a.add_argument("old"), a.add_argument("new"), a.add_argument("goal", nargs="?", type=float, default=2.7)
    a.add_argument("--listed", action="store_true"), a.add_argument("--without")
    a = a.parse_args()
    days = sorted(set(open(a.days).read().split()) - set(open(a.without).read().split() if a.without else []))
    tor, war = prepare.tornadoes(a.work), prepare.warnings(a.work)
    total = np.array([sum(x["day"] == d for x in tor) for d in days], float)
    got = {}
    for name, f in (("old", a.old), ("new", a.new)):
        q = pd.read_parquet(f)
        q["day"] = q.day.astype(str)
        q = q[q.day.isin(set(days))].assign(id=lambda x: x.id.astype(object).fillna("").astype(str), t=lambda x: x.t.astype(float))
        b = q.day.map(prepare.run.begins)
        q = q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)]
        got[name], h = count(J.at_tornado(q) if a.listed else q, days, tor, war, a.goal)
        g = {k: int(v.sum()) for k, v in got[name].items()}
        print(f"{name}: level {h:.4g}, {g['marks'] / len(days):.2f} marks a day, right {g['right']} ({100 * g['right'] / max(g['marks'], 1):.1f} of 100): to come {g['to come']}, on ground {g['on ground']}, over {g['over']}; before a warning or without one {g['early']}; tornadoes found {g['found']} of {int(total.sum())}")
    J.DRAWS = DRAWS
    w, big = J.draws(days), np.argsort(-total, kind="stable")[:3]
    print(f"\n{len(days)} days, {int(total.sum())} tornadoes; the three biggest: {', '.join(days[k] for k in big)}\nnew minus old, in all [99.5%] [99%] [95%] [90%]; without the three biggest days [90%]")
    for k in (*KINDS, "found"):
        d = got["new"][k] - got["old"][k]
        r = d @ w
        e = d.copy()
        e[big] = 0
        span = lambda x, p: "[{:+.0f} to {:+.0f}]".format(*np.percentile(x, [50 - p / 2, 50 + p / 2]))
        print(f"  {k:10s} {d.sum():+5.0f} {span(r, 99.5)} {span(r, 99)} {span(r, 95)} {span(r, 90)}; {e.sum():+5.0f} {span(e @ w, 90)}")


if __name__ == "__main__":
    main()
